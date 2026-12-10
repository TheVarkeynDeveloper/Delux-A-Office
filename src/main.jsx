  }, []);

  const chosen = ACCESS_OPTIONS.find(option => option.id === access?.id) || ACCESS_OPTIONS[0];
  const ChosenIcon = chosen.icon;

  const submitCredentials = async (event) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const endpoint = mode === "register" ? "/register" : "/login";
      const body = mode === "register"
        ? { username, password, privacy_acknowledged: privacyAccepted, privacy_notice_version: "2026-12-09-v1" }
        : { username, password, access_type: chosen.id };
      const response = await fetch(API_BASE + "/api/v1/auth" + endpoint, {
        method: "POST", credentials: "include",
        headers: {"Content-Type":"application/json"},
        body: JSON.stringify(body)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || `Sunucu isteği reddetti (${response.status}).`);
      if (!data.user) throw new Error("Giriş yanıtı geçersiz.");

      // Do not open the dashboard until the browser proves it stored and sends
      // the HttpOnly session cookie. This prevents a false-success login that
      // appears to work until the next page refresh.
      const sessionResponse = await fetch(API_BASE + "/api/v1/auth/me", {
        method: "GET",
        credentials: "include",
        cache: "no-store",
        headers: {"Accept": "application/json"}
      });
      const sessionData = await sessionResponse.json().catch(() => ({}));
      if (!sessionResponse.ok || sessionData?.authenticated !== true || !sessionData?.user) {
        if (sessionResponse.status === 401) {
          throw new Error("Giriş kabul edildi ancak oturum çerezi tarayıcıda doğrulanamadı. Çerezleri engelleyen ayarı kapatıp tekrar dene.");
        }
        throw new Error(sessionData.detail || `Oturum doğrulanamadı (${sessionResponse.status}). Tekrar dene.`);
      }
      onAuthenticated(sessionData.user);
    } catch (e) {
      setError(e.message || "Giriş tamamlanamadı. Tekrar dene.");
    } finally { setBusy(false); }
  };

  return <main className="entry-shell">
    <div className="entry-bg-grid"/>
    <div className="entry-glow entry-glow-red"/>
    <div className="entry-glow entry-glow-purple"/>
    <div className="entry-scanline"/>
    <header className="entry-top">
      <div className="entry-brand">
        <div className="entry-brand-mark"><Terminal size={24}/></div>
        <div><b>DELUX <i>HACK TOOLS</i></b><small>SECURE ACCESS TERMINAL</small></div>
      </div>