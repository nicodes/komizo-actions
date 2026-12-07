"""Workflow filenames, triggers and dependency admission share one name."""
from pathlib import Path
import tomllib
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[1]


class WorkflowNames(unittest.TestCase):
    def test_every_workflow_execution_has_an_explicit_label(self):
        paths = list((ROOT / '.github/workflows').glob('*.yml'))
        self.assertTrue(paths)
        for path in paths:
            document = yaml.safe_load(path.read_text())
            with self.subTest(workflow=path.name):
                for job in document['jobs'].values():
                    self.assertTrue(job.get('name'))
                    for step in job.get('steps', []):
                        self.assertTrue(step.get('name'))

    def test_dependency_trigger_and_policy_select_the_current_test_workflow(self):
        directory = ROOT / '.github/workflows'
        build = yaml.safe_load((directory / 'ci.yml').read_text())
        dependency = yaml.safe_load((directory / 'merge.yml').read_text())
        policy = tomllib.loads((ROOT / 'akros.toml').read_text())['merge']
        self.assertEqual(build['name'], 'ci')
        self.assertEqual(dependency[True]['workflow_run']['workflows'], [build['name']])
        self.assertTrue(policy['validate_stale'])
        self.assertEqual(policy['required_checks'], ['Build and test'])
        aggregate = build['jobs']['build-test']
        self.assertIn('github.event.pull_request.draft != true', aggregate['if'])
        self.assertIn('ci', aggregate['needs'])
        self.assertIn('Validate dependency merge', build['jobs']['ci']['name'])


if __name__ == '__main__': unittest.main()
