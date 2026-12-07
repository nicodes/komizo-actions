"""Keep the repository's own source CI checkout and clean-tree guard closed."""
from pathlib import Path
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[1]


class CleanSourceTree(unittest.TestCase):
    def test_ci_only_checks_out_its_own_source(self):
        workflow = yaml.safe_load((ROOT / '.github/workflows/ci.yml').read_text())
        steps = workflow['jobs']['ci']['steps']
        checkouts = [step for step in steps if str(step.get('uses', '')).startswith('actions/checkout@')]
        self.assertEqual([step['name'] for step in checkouts], ['Check out source'])
        self.assertNotIn('repository', checkouts[0]['with'])
        self.assertFalse(checkouts[0]['with']['persist-credentials'])
        tested = next(step for step in steps if step['name'] == 'Test')
        self.assertIn('mise run check', tested['run'])
        self.assertIn('git diff --exit-code HEAD', tested['run'])
