import unittest
from measure import PROFILE, PAGES, EXTRA_STATES, ENHANCED_MODAL_STATES, evidence_errors


class EvidenceTests(unittest.TestCase):
    def setUp(self):
        names = set(PAGES) | EXTRA_STATES
        self.rows = {str(w): {"page_errors": [], "cases": {
            name: {"document": w, "viewport": w, "dialogContained": True, "dialogFocus": True, "backgroundInert": True, "enhancedControls": [{"height": 44}]} for name in names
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

    def test_new_modal_regressions(self):
        case = self.rows[self.width]["cases"]["meeting-collaboration"]
        case.update(dialogContained=False, backgroundInert=False, enhancedControls=[{"height": 24}])
        errors = evidence_errors(self.rows)
        self.assertIn(f"{self.width}/meeting-collaboration: modal horizontal overflow", errors)
        self.assertIn(f"{self.width}/meeting-collaboration: modal focus or inert failure", errors)
        self.assertIn(f"{self.width}/meeting-collaboration: interactive target below 40px", errors)

    def test_page_error_and_overflow(self):
        row = self.rows[self.width]
        row["page_errors"].append("test error")
        row["cases"]["entry"]["document"] += 2
        self.assertIn(f"{self.width}: page error: test error", evidence_errors(self.rows))
        self.assertIn(f"{self.width}/entry: document horizontal overflow", evidence_errors(self.rows))


if __name__ == "__main__":
    unittest.main()
