import unittest
from measure import PROFILE, PAGES, evidence_errors


class EvidenceTests(unittest.TestCase):
    def setUp(self):
        names = set(PAGES) | {"loading", "entry", "copy", "meeting-dialog", "recommend-error", "roles", "empty"}
        self.rows = {str(w): {"page_errors": [], "cases": {
            name: {"document": w, "viewport": w} for name in names
        }} for w in PROFILE["widths"]}
        self.width = str(PROFILE["widths"][0])

    def test_complete(self):
        self.assertEqual(evidence_errors(self.rows), [])

    def test_missing_viewport(self):
        del self.rows[self.width]
        self.assertIn(f"{self.width}: missing viewport", evidence_errors(self.rows))

    def test_missing_state(self):
        del self.rows[self.width]["cases"]["entry"]
        self.assertIn(f"{self.width}: missing state entry", evidence_errors(self.rows))

    def test_page_error_and_overflow(self):
        row = self.rows[self.width]
        row["page_errors"].append("test error")
        row["cases"]["entry"]["document"] += 2
        self.assertIn(f"{self.width}: page error: test error", evidence_errors(self.rows))
        self.assertIn(f"{self.width}/entry: document horizontal overflow", evidence_errors(self.rows))


if __name__ == "__main__":
    unittest.main()
