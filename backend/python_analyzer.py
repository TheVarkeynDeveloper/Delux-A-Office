"""Read-only Python static analysis for uploaded source files.

Uploaded source is parsed and inspected; it is never executed or written to disk.
"""
from __future__ import annotations

import ast
import asyncio
import builtins
import re
import time
from collections import defaultdict, deque
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from pyflakes.api import check as pyflakes_check

from backend.auth import current_user

router = APIRouter()
MAX_SOURCE_BYTES = 300 * 1024
RATE_WINDOW_SECONDS = 60
RATE_LIMIT = 6
_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
_RATE_LOCK = asyncio.Lock()

_PLACEHOLDERS = {
    "changeme", "change-me", "your-key", "your_api_key", "example",
    "example-key", "test", "password", "secret", "none", "null", "xxx",
}


class PythonAnalysisRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    filename: str = Field(min_length=1, max_length=160)
    source: str = Field(min_length=1, max_length=MAX_SOURCE_BYTES)


class PyflakesCollector:
    """Small reporter adapter so pyflakes findings stay structured."""
    def __init__(self) -> None:
        self.findings: list[dict] = []

    def unexpectedError(self, filename, message) -> None:
        self.findings.append({
            "line": 1, "column": 1, "code": "PyflakesInternalError",
            "message": f"Pyflakes analiz hatası: {message}",
        })

    def syntaxError(self, filename, message, lineno, offset, text) -> None:
        self.findings.append({
            "line": int(lineno or 1), "column": int(offset or 1),
            "code": "PyflakesSyntaxError", "message": str(message),
        })

    def flake(self, message) -> None:
        self.findings.append({
            "line": int(getattr(message, "lineno", 1) or 1),
            "column": int(getattr(message, "col", 0) or 0) + 1,
            "code": message.__class__.__name__,
            "message": str(message),
        })


class StaticChecks(ast.NodeVisitor):
    def __init__(self, source: str) -> None:
        self.source = source
        self.lines = source.splitlines()
        self.findings: list[dict] = []
        self.functions = 0
        self.classes = 0
        self.imports = 0
        self.complexity_hotspots = 0

    def add(self, code: str, severity: str, category: str, line: int,
            message: str, suggestion: str, column: int = 1) -> None:
        self.findings.append({
            "code": code, "severity": severity, "category": category,
            "line": max(1, int(line or 1)), "column": max(1, int(column or 1)),
            "message": message, "suggestion": suggestion,
        })

    @staticmethod
    def _target_names(target) -> list[str]:
        names = []
        for node in ast.walk(target):
            if isinstance(node, ast.Name):
                names.append(node.id)
        return names

    @staticmethod
    def _mutable_default(node) -> bool:
        if isinstance(node, (ast.List, ast.Dict, ast.Set)):
            return True
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
            return node.func.id in {"list", "dict", "set"}
        return False

    @staticmethod
    def _complexity(node) -> int:
        score = 1
        branches = (ast.If, ast.For, ast.AsyncFor, ast.While, ast.ExceptHandler,
                    ast.IfExp, ast.comprehension)
        for child in ast.walk(node):
            if isinstance(child, branches):
                score += 1
            elif isinstance(child, ast.BoolOp):
                score += max(0, len(child.values) - 1)
        return score

    def visit_Import(self, node: ast.Import) -> None:
        self.imports += len(node.names)
        self.generic_visit(node)

    def visit_ImportFrom(self, node: ast.ImportFrom) -> None:
        self.imports += len(node.names)
        self.generic_visit(node)

    def visit_ClassDef(self, node: ast.ClassDef) -> None:
        self.classes += 1
        if node.name in vars(builtins):
            self.add("SHADOW_BUILTIN", "warning", "Kod kalitesi", node.lineno,
                     f"'{node.name}' yerleşik Python ismiyle aynı adı taşıyan bir sınıf.",
                     "Sınıfa daha açıklayıcı ve yerleşik isimlerle çakışmayan bir ad ver.")
        self.generic_visit(node)

    def visit_FunctionDef(self, node: ast.FunctionDef) -> None:
        self._check_function(node)

    def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef) -> None:
        self._check_function(node)

    def _check_function(self, node) -> None:
        self.functions += 1
        if node.name in vars(builtins):
            self.add("SHADOW_BUILTIN", "warning", "Kod kalitesi", node.lineno,
                     f"'{node.name}' fonksiyonu yerleşik Python ismini gölgeliyor.",
                     "Fonksiyona yerleşik isimlerle çakışmayan bir ad ver.")
        defaults = list(node.args.defaults) + [item for item in node.args.kw_defaults if item is not None]
        if any(self._mutable_default(item) for item in defaults):
            self.add("MUTABLE_DEFAULT", "warning", "Hata riski", node.lineno,
                     "Fonksiyon varsayılan parametresinde değiştirilebilir liste/sözlük/küme kullanılmış.",
                     "Varsayılanı None yap ve değiştirilebilir nesneyi fonksiyon içinde oluştur.")
        arg_count = len(node.args.posonlyargs) + len(node.args.args) + len(node.args.kwonlyargs)
        if arg_count > 8:
            self.add("TOO_MANY_ARGUMENTS", "info", "Bakım kolaylığı", node.lineno,
                     f"Fonksiyon {arg_count} parametre alıyor; kullanımı ve test edilmesi zorlaşabilir.",
                     "İlgili parametreleri bir ayar nesnesinde/dataclass içinde grupla.")
        end_line = getattr(node, "end_lineno", node.lineno)
        if end_line - node.lineno + 1 > 80:
            self.add("LONG_FUNCTION", "warning", "Bakım kolaylığı", node.lineno,
                     f"Fonksiyon yaklaşık {end_line - node.lineno + 1} satır sürüyor.",
                     "Fonksiyonu tek sorumluluklu, daha küçük yardımcı fonksiyonlara böl.")
        complexity = self._complexity(node)
        if complexity > 12:
            self.complexity_hotspots += 1
            self.add("HIGH_COMPLEXITY", "warning", "Bakım kolaylığı", node.lineno,
                     f"Fonksiyonun yaklaşık dallanma karmaşıklığı {complexity}.",
                     "Koşulları küçük fonksiyonlara ayır; erken dönüşler veya sadeleştirilmiş koşullar kullan.")
        self.generic_visit(node)

    def visit_ExceptHandler(self, node: ast.ExceptHandler) -> None:
        if node.type is None:
            self.add("BARE_EXCEPT", "warning", "Hata yönetimi", node.lineno,
                     "Çıplak 'except:' bloğu tüm istisnaları yakalayabilir; sistem çıkışlarını da gizleyebilir.",
                     "Beklenen istisna türlerini açıkça yakala (ör. ValueError veya OSError).")
        if isinstance(node.type, ast.Name) and node.type.id == "BaseException":
            self.add("CATCH_BASE_EXCEPTION", "warning", "Hata yönetimi", node.lineno,
                     "BaseException yakalanıyor; KeyboardInterrupt ve SystemExit gibi akış kontrolleri de kapsanır.",
                     "Genellikle Exception veya beklenen özel hata sınıflarını kullan.")
        if isinstance(node.type, ast.Name) and node.type.id == "Exception":
            if len(node.body) == 1 and isinstance(node.body[0], ast.Pass):
                self.add("SILENT_EXCEPTION", "warning", "Hata yönetimi", node.lineno,
                         "Exception bloğu hatayı tamamen sessizce yutuyor.",
                         "Hatayı kaydet, kullanıcıya anlamlı geri bildirim ver veya yalnızca beklenen hataları yakala.")
        self.generic_visit(node)

    def visit_Call(self, node: ast.Call) -> None:
        called = node.func.id if isinstance(node.func, ast.Name) else (
            node.func.attr if isinstance(node.func, ast.Attribute) else "")
        if called in {"eval", "exec"}:
            self.add("DYNAMIC_CODE", "warning", "Güvenlik", node.lineno,
                     f"'{called}()' çalışma anında metin içeriğini kod olarak değerlendiriyor.",
                     "Mümkünse ast.literal_eval, JSON veya açıkça tanımlanmış bir ayrıştırıcı kullan.")
        if called in {"run", "Popen", "call", "check_call", "check_output"}:
            if any(keyword.arg == "shell" and isinstance(keyword.value, ast.Constant)
                   and keyword.value.value is True for keyword in node.keywords):
                self.add("SUBPROCESS_SHELL_TRUE", "warning", "Güvenlik", node.lineno,
                         "Alt süreç çağrısında shell=True kullanılıyor; dış girdiler komut enjeksiyonu riski oluşturabilir.",
                         "Komutu argüman listesi olarak ver ve shell=True kullanmaktan kaçın.")
        if called in {"load", "loads"} and isinstance(node.func, ast.Attribute):
            if isinstance(node.func.value, ast.Name) and node.func.value.id == "pickle":
                self.add("PICKLE_DESERIALIZATION", "warning", "Güvenlik", node.lineno,
                         "pickle verisi güvenilir olmayan kaynaktan gelirse kod çalıştırma riski taşıyabilir.",
                         "Kaynağa güvenmiyorsan JSON gibi güvenli bir veri biçimi kullan.")
        self.generic_visit(node)

    def _check_secret(self, targets, value, line: int) -> None:
        if not isinstance(value, ast.Constant) or not isinstance(value.value, str):
            return
        text = value.value.strip()
        if len(text) < 8 or text.lower() in _PLACEHOLDERS:
            return
        if re.search(r"(password|passwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token)", " ".join(targets), re.I):
            self.add("POSSIBLE_HARDCODED_SECRET", "warning", "Güvenlik", line,
                     "Parola/anahtar/token benzeri bir değişkene doğrudan metin atanmış olabilir.",
                     "Gerçek sırrı kaynak koddan çıkar; ortam değişkeni veya gizli anahtar deposu kullan.")

    def visit_Assign(self, node: ast.Assign) -> None:
        names = []
        for target in node.targets:
            names.extend(self._target_names(target))
        self._check_secret(names, node.value, node.lineno)
        self.generic_visit(node)

    def visit_AnnAssign(self, node: ast.AnnAssign) -> None:
        self._check_secret(self._target_names(node.target), node.value, node.lineno)
        self.generic_visit(node)

    def visit_Compare(self, node: ast.Compare) -> None:
        comparators = [node.left, *node.comparators]
        if any(isinstance(item, ast.Constant) and item.value is None for item in comparators):
            if any(isinstance(op, (ast.Eq, ast.NotEq)) for op in node.ops):
                self.add("NONE_COMPARISON", "info", "Kod kalitesi", node.lineno,
                         "None değeri == veya != ile karşılaştırılıyor.",
                         "None kontrolünde 'is None' veya 'is not None' kullan.")
        self.generic_visit(node)


def _pyflakes_suggestion(code: str, message: str) -> tuple[str, str]:
    lower = message.lower()
    if code in {"UndefinedName", "UndefinedLocal"} or "undefined name" in lower:
        return ("error", "Bu isim tanımlı değil veya yazımı farklı. Değişkeni/fonksiyonu tanımla, doğru isimle değiştir ya da gereken modülü import et.")
    if "imported but unused" in lower or code == "UnusedImport":
        return ("warning", "Kullanılmayan importu sil veya gerçekten kullan. Sadece gerekli modülleri tut.")
    if "assigned to but never used" in lower or code == "UnusedVariable":
        return ("warning", "Değişkenin değerini kullan veya gereksiz atamayı kaldır.")
    if "redefinition" in lower or code == "RedefinedWhileUnused":
        return ("warning", "Aynı isimli tanımı gözden geçir; önceki değere ihtiyacın varsa farklı isim kullan.")
    if "import *" in lower:
        return ("warning", "Yıldızlı import yerine ihtiyaç duyduğun isimleri açıkça import et.")
    return ("warning", "Bu uyarıdaki ismi ve ilgili satırı kontrol et; kullanılmayan veya çakışan tanımı düzelt.")


def _fix_example(code: str, message: str) -> str | None:
    """Return a small, safe correction pattern when the finding has a known fix."""
    lower = message.lower()
    if code in {"UndefinedName", "UndefinedLocal"} or "undefined name" in lower:
        match = re.search(r"undefined name ['\"]([^'\"]+)['\"]", message, re.I)
        name = match.group(1) if match else "name"
        return f"{name} = ...  # kullanmadan önce tanımla veya doğru modülden import et"
    if code == "UnusedImport" or "imported but unused" in lower:
        return "# Kullanılmıyorsa ilgili import satırını kaldır."
    if code == "UnusedVariable" or "assigned to but never used" in lower:
        return "# Değişkeni gerçekten kullan veya gereksiz atamayı kaldır."
    if code == "MUTABLE_DEFAULT":
        return "def process(items=None):\n    if items is None:\n        items = []\n    # devam eden işlemler"
    if code == "BARE_EXCEPT":
        return "try:\n    run_task()\nexcept (ValueError, OSError) as exc:\n    print(f\"İşlem başarısız: {exc}\")"
    if code == "CATCH_BASE_EXCEPTION":
        return "try:\n    run_task()\nexcept Exception as exc:\n    log_error(exc)"
    if code == "SILENT_EXCEPTION":
        return "except Exception:\n    logger.exception(\"İşlem başarısız\")\n    raise"
    if code == "DYNAMIC_CODE":
        return "import ast\nvalue = ast.literal_eval(text)  # yalnızca Python literal verileri için"
    if code == "SUBPROCESS_SHELL_TRUE":
        return "subprocess.run([\"program\", argument], check=True)  # shell=True kullanma"
    if code == "PICKLE_DESERIALIZATION":
        return "import json\nvalue = json.loads(untrusted_text)"
    if code == "POSSIBLE_HARDCODED_SECRET":
        return "import os\napi_key = os.environ[\"API_KEY\"]"
    if code == "NONE_COMPARISON":
        return "if value is None:\n    handle_missing_value()"
    if code == "SHADOW_BUILTIN":
        return "def parse_items(value):  # 'list', 'str', 'id' gibi yerleşik isimleri gölgeleme\n    return value"
    if code == "TOO_MANY_ARGUMENTS":
        return "@dataclass\nclass Options:\n    # ilişkili parametreleri burada grupla\n    pass"
    if code == "HIGH_COMPLEXITY":
        return "def handle_one_case(case):\n    # bir koşul grubunu ayrı fonksiyona taşı\n    ..."
    if code == "LONG_FUNCTION":
        return "# Fonksiyonu tek sorumluluklu küçük yardımcı fonksiyonlara böl."
    if code == "LONG_LINE":
        return "message = (\n    first_part\n    + second_part\n)"
    if code == "TRAILING_WHITESPACE":
        return "# Satır sonundaki boşluk ve sekme karakterlerini sil."
    if code == "COMPILE_ERROR":
        return "# Derleyicinin bildirdiği satırdaki kontrol akışını ve blok kapsamını düzelt."
    if code == "SYNTAX_ERROR":
        return "# Hata satırındaki girinti, parantez, iki nokta üst üste ve tırnak eşleşmesini kontrol et."
    if code == "RedefinedWhileUnused" or "redefinition" in lower:
        return "# Aynı isimli tanımları gözden geçir; gerekiyorsa farklı ve açıklayıcı isimler kullan."
    return None


def analyze_python_source(filename: str, source: str) -> dict:
    source = source.lstrip("\ufeff")
    lines = source.splitlines()
    findings: list[dict] = []
    try:
        tree = ast.parse(source, filename=filename, type_comments=True)
    except SyntaxError as exc:
        line = int(exc.lineno or 1)
        column = int(exc.offset or 1)
        message = exc.msg or "Python sözdizimi hatası."
        suggestion = "Girinti seviyesini, iki nokta üst üste ':' işaretini, parantezleri ve tırnakları bu satır çevresinde kontrol et."
        if "indent" in message.lower():
            suggestion = "Aynı bloktaki satırların girintisini tutarlı yap; tab ve boşlukları karıştırma."
        elif "never closed" in message.lower() or "was never closed" in message.lower():
            suggestion = "Açılmamış kalan parantez, köşeli parantez veya süslü parantezi tamamla."
        findings.append({
            "code": "SYNTAX_ERROR", "severity": "error", "category": "Sözdizimi",
            "line": line, "column": column, "message": message,
            "suggestion": suggestion,
        })
        return _build_report(filename, source, findings, {
            "functions": 0, "classes": 0, "imports": 0, "complexity_hotspots": 0,
        }, syntax_failed=True)
    except (RecursionError, ValueError) as exc:
        raise HTTPException(status_code=422, detail="Kod Python ayrıştırıcısı tarafından güvenli biçimde işlenemedi; dosya çok derin veya bozuk olabilir.") from exc

    # compile() yalnızca derleyici doğrulaması yapar; kod nesnesi oluşturur ama çalıştırmaz.
    compile_failed = False
    try:
        compile(source, filename, "exec", dont_inherit=True)
    except SyntaxError as exc:
        compile_failed = True
        message = exc.msg or "Python derleme hatası."
        findings.append({
            "code": "COMPILE_ERROR", "severity": "error", "category": "Derleme",
            "line": int(exc.lineno or 1), "column": int(exc.offset or 1),
            "message": message,
            "suggestion": "Python derleyicisinin işaret ettiği satırdaki blok kapsamını veya kontrol akışını düzelt. Bu kontrol kodu çalıştırmaz.",
        })
    except (RecursionError, ValueError, MemoryError) as exc:
        raise HTTPException(status_code=422, detail="Kod derleyici kontrolünde güvenli biçimde işlenemedi; dosya çok derin veya bozuk olabilir.") from exc

    collector = PyflakesCollector()
    pyflakes_check(source, filename, collector)
    for item in collector.findings:
        severity, suggestion = _pyflakes_suggestion(item["code"], item["message"])
        findings.append({
            **item, "severity": severity, "category": "İsim / import analizi",
            "suggestion": suggestion,
        })

    checks = StaticChecks(source)
    checks.visit(tree)
    findings.extend(checks.findings)

    for number, line_text in enumerate(lines, start=1):
        if len(line_text) > 119:
            findings.append({
                "code": "LONG_LINE", "severity": "info", "category": "Biçim",
                "line": number, "column": 120,
                "message": f"Satır {len(line_text)} karakter; önerilen 119 karakter sınırını aşıyor.",
                "suggestion": "Uzun ifadeyi parantez içinde birden fazla satıra böl.",
            })
        if line_text.rstrip(" \t") != line_text:
            findings.append({
                "code": "TRAILING_WHITESPACE", "severity": "info", "category": "Biçim",
                "line": number, "column": len(line_text),
                "message": "Satır sonunda gereksiz boşluk veya sekme var.",
                "suggestion": "Satır sonundaki gereksiz boşlukları kaldır.",
            })

    unique = {}
    for finding in findings:
        key = (finding.get("code"), finding.get("line"), finding.get("column"), finding.get("message"))
        unique[key] = finding
    findings = sorted(unique.values(), key=lambda item: (
        {"error": 0, "warning": 1, "info": 2}.get(item["severity"], 3),
        item["line"], item["column"],
    ))

    metrics = {
        "functions": checks.functions,
        "classes": checks.classes,
        "imports": checks.imports,
        "complexity_hotspots": checks.complexity_hotspots,
    }
    for finding in findings:
        example = _fix_example(finding["code"], finding["message"])
        if example:
            finding["fix_example"] = example
    return _build_report(filename, source, findings, metrics, syntax_failed=compile_failed)


def _build_report(filename: str, source: str, findings: list[dict],
                  metrics: dict, syntax_failed: bool = False) -> dict:
    errors = sum(item["severity"] == "error" for item in findings)
    warnings = sum(item["severity"] == "warning" for item in findings)
    infos = sum(item["severity"] == "info" for item in findings)
    high_risk = sum(item["code"] in {
        "DYNAMIC_CODE", "SUBPROCESS_SHELL_TRUE", "POSSIBLE_HARDCODED_SECRET",
        "PICKLE_DESERIALIZATION",
    } for item in findings)
    score = 0.0 if syntax_failed else round(max(0.0, 10.0 - errors * 2.2 - high_risk * 1.15 - (warnings - high_risk) * 0.55 - infos * 0.08), 1)
    grade = (
        "Mükemmel" if score >= 9 else
        "İyi" if score >= 7 else
        "Geliştirilmeli" if score >= 5 else
        "Zayıf" if score >= 3 else "Kritik"
    )
    if not findings:
        summary = "Statik kontrollerde hata veya uyarı bulunmadı."
    else:
        parts = []
        if errors:
            parts.append(f"{errors} hata")
        if warnings:
            parts.append(f"{warnings} uyarı")
        if infos:
            parts.append(f"{infos} iyileştirme notu")
        summary = ", ".join(parts) + " bulundu."
    nonempty_lines = [line for line in source.splitlines() if line.strip()]
    metrics = {
        "lines": len(source.splitlines()),
        "code_lines": len(nonempty_lines),
        "errors": errors,
        "warnings": warnings,
        "info": infos,
        **metrics,
    }
    return {
        "filename": filename,
        "score": score,
        "grade": grade,
        "summary": summary,
        "metrics": metrics,
        "findings": findings,
        "engine": "Python AST + Pyflakes + Delux kalite/güvenlik kontrolleri",
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "execution": "Kod yürütülmedi; yalnızca statik analiz yapıldı.",
    }


async def _enforce_analysis_limit(user_id: str) -> None:
    now = time.monotonic()
    async with _RATE_LOCK:
        bucket = _RATE_BUCKETS[user_id]
        while bucket and now - bucket[0] > RATE_WINDOW_SECONDS:
            bucket.popleft()
        if len(bucket) >= RATE_LIMIT:
            raise HTTPException(status_code=429, detail="Analiz sınırına ulaşıldı. Bir dakika içinde en fazla 6 analiz yapılabilir.")
        bucket.append(now)
        if len(_RATE_BUCKETS) > 5000:
            for key in list(_RATE_BUCKETS):
                old = _RATE_BUCKETS[key]
                while old and now - old[0] > RATE_WINDOW_SECONDS:
                    old.popleft()
                if not old:
                    _RATE_BUCKETS.pop(key, None)


@router.post("/api/v1/python/analyze")
async def analyze_python_file(request: Request, payload: PythonAnalysisRequest,
                              user=Depends(current_user)):
    filename = re.split(r"[\\/]", payload.filename.strip())[-1]
    if not filename.lower().endswith(".py") or filename in {"", ".", ".."}:
        raise HTTPException(status_code=400, detail="Yalnızca .py uzantılı dosyalar analiz edilebilir.")
    try:
        source_bytes = payload.source.encode("utf-8")
    except UnicodeEncodeError as exc:
        raise HTTPException(status_code=400, detail="Dosya UTF-8 metne dönüştürülemedi.") from exc
    if len(source_bytes) > MAX_SOURCE_BYTES:
        raise HTTPException(status_code=413, detail="Dosya boyutu 300 KB sınırını aşıyor.")
    if not payload.source.strip():
        raise HTTPException(status_code=400, detail="Analiz edilecek Python kodu boş.")
    await _enforce_analysis_limit(str(user["id"]))
    return await asyncio.to_thread(analyze_python_source, filename[:160], payload.source)
