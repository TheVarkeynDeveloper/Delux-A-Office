import unittest
from pydantic import ValidationError

from backend.watch_party import (
    WatchPartyCreateBody,
    WatchPartyJoinBody,
    RoomCodeBody,
    ProposalBody,
    ProposalVoteBody,
    normalize_media_source,
    evaluate_proposal_votes,
)


class MediaSourceValidationTests(unittest.TestCase):
    def test_normalizes_youtube_watch_url(self):
        source = normalize_media_source("https://www.youtube.com/watch?v=aqz-KE-bpKQ")
        self.assertEqual(source["kind"], "youtube")
        self.assertEqual(source["video_id"], "aqz-KE-bpKQ")

    def test_normalizes_youtu_be_short_link(self):
        source = normalize_media_source("https://youtu.be/aqz-KE-bpKQ")
        self.assertEqual(source["video_id"], "aqz-KE-bpKQ")

    def test_accepts_direct_https_mp4_and_webm_only(self):
        source = normalize_media_source("https://cdn.example.org/movies/sample.mp4")
        self.assertEqual(source, {
            "kind": "direct",
            "url": "https://cdn.example.org/movies/sample.mp4",
            "quality_note": "Kaynak dosyanın desteklediği kalite",
        })
        with self.assertRaises(ValueError):
            normalize_media_source("https://cdn.example.org/movies/sample.m3u8")

    def test_rejects_private_or_local_media_hosts(self):
        for url in (
            "http://example.org/movie.mp4",
            "https://localhost/movie.mp4",
            "https://127.0.0.1/movie.mp4",
            "https://192.168.1.10/movie.mp4",
            "https://169.254.169.254/latest/movie.mp4",
            "https://example.local/movie.mp4",
        ):
            with self.subTest(url=url):
                with self.assertRaises(ValueError):
                    normalize_media_source(url)

    def test_rejects_unknown_youtube_hosts_and_missing_ids(self):
        for url in (
            "https://youtube.example.com/watch?v=aqz-KE-bpKQ",
            "https://youtube.com/watch",
            "https://youtube.com.evil.example/watch?v=aqz-KE-bpKQ",
        ):
            with self.subTest(url=url):
                with self.assertRaises(ValueError):
                    normalize_media_source(url)


class WatchPartyContractsTests(unittest.TestCase):
    def test_room_capacity_is_bounded(self):
        self.assertEqual(WatchPartyCreateBody(capacity=8).capacity, 8)
        for value in (1, 13, 100):
            with self.subTest(capacity=value), self.assertRaises(ValidationError):
                WatchPartyCreateBody(capacity=value)

    def test_room_visibility_defaults_to_private(self):
        self.assertEqual(WatchPartyCreateBody().visibility, "private")

    def test_room_visibility_can_be_public_or_private(self):
        self.assertEqual(WatchPartyCreateBody(visibility="public").visibility, "public")
        self.assertEqual(WatchPartyCreateBody(visibility="private").visibility, "private")
        with self.assertRaises(ValidationError):
            WatchPartyCreateBody(visibility="friends")

    def test_room_close_uses_a_valid_room_code_contract(self):
        self.assertEqual(RoomCodeBody(code="AB12CD").code, "AB12CD")
        with self.assertRaises(ValidationError):
            RoomCodeBody(code="bad")

    def test_join_code_has_strict_format(self):
        self.assertEqual(WatchPartyJoinBody(code="AB12CD").code, "AB12CD")
        for value in ("abc123", "ABC-12", "ABC", "1234567"):
            with self.subTest(code=value), self.assertRaises(ValidationError):
                WatchPartyJoinBody(code=value)

    def test_proposal_requires_a_title_and_media_url(self):
        valid = ProposalBody(title="Public domain short film", url="https://youtu.be/aqz-KE-bpKQ", rights_confirmed=True)
        self.assertEqual(valid.title, "Public domain short film")
        with self.assertRaises(ValidationError):
            ProposalBody(title="", url="https://youtu.be/aqz-KE-bpKQ")
        with self.assertRaises(ValidationError):
            ProposalBody(title="Missing URL")

    def test_proposal_action_defaults_to_suggest_and_accepts_host_start(self):
        default = ProposalBody(title="Test video", url="https://youtu.be/aqz-KE-bpKQ", rights_confirmed=True)
        self.assertEqual(default.action, "suggest")
        direct = ProposalBody(title="Test video", url="https://youtu.be/aqz-KE-bpKQ", rights_confirmed=True, action="host_start")
        self.assertEqual(direct.action, "host_start")
        with self.assertRaises(ValidationError):
            ProposalBody(title="Test video", url="https://youtu.be/aqz-KE-bpKQ", action="bypass")

    def test_vote_accepts_only_approve_or_reject(self):
        self.assertEqual(ProposalVoteBody(vote="approve").vote, "approve")
        with self.assertRaises(ValidationError):
            ProposalVoteBody(vote="maybe")


class ProposalApprovalTests(unittest.TestCase):
    def test_approval_requires_every_other_member(self):
        electorate = {"member-a", "member-b"}
        self.assertEqual(evaluate_proposal_votes(electorate, {"member-a": "approve"}), "pending")
        self.assertEqual(
            evaluate_proposal_votes(electorate, {"member-a": "approve", "member-b": "approve"}),
            "approved",
        )

    def test_one_rejection_cancels_proposal(self):
        electorate = {"member-a", "member-b"}
        self.assertEqual(
            evaluate_proposal_votes(electorate, {"member-a": "approve", "member-b": "reject"}),
            "rejected",
        )

    def test_votes_from_non_members_do_not_count(self):
        electorate = {"member-a"}
        self.assertEqual(evaluate_proposal_votes(electorate, {"stranger": "approve"}), "pending")



class HostRecoveryTests(unittest.TestCase):
    def test_keeps_active_host(self):
        from backend.watch_party import choose_room_host
        self.assertEqual(choose_room_host(["owner", "member"], "owner"), ("owner", False))

    def test_promotes_first_active_member_when_host_is_stale(self):
        from backend.watch_party import choose_room_host
        self.assertEqual(choose_room_host(["member-a", "member-b"], "stale-owner"), ("member-a", True))

    def test_returns_empty_host_when_no_members_remain(self):
        from backend.watch_party import choose_room_host
        self.assertEqual(choose_room_host([], "stale-owner"), ("", True))

    def test_room_state_only_needs_lock_when_stale_seats_or_missing_owner_exist(self):
        from backend.watch_party import room_needs_reconciliation
        self.assertFalse(room_needs_reconciliation(0, ["owner", "member"], "owner"))
        self.assertTrue(room_needs_reconciliation(1, ["owner", "member"], "owner"))
        self.assertTrue(room_needs_reconciliation(0, ["member"], "owner"))


if __name__ == "__main__":
    unittest.main()
