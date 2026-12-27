/** The questions of the bench beside a sentence: enough of them in every language, and shared by the models of one family. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { LANGS } from '#app/lib/lang';
import { TEST_LIMITS } from '#app/lib/ai/tutor/ask-table';
import { allPageJobs, pageJobsOf, type PageJob } from '../../../scripts/tutor-bench/jobs';

const nameOf = ({ feature, target, source, item }: PageJob): string => [feature, target, source, item.id].join(' ');

describe('the questions beside a sentence', () => {
  const jobs = allPageJobs();

  it('are enough for a result in every language, with a third from each of the others', () => {
    for (const target of LANGS) {
      const count = (feature: PageJob['feature']): number =>
        jobs.filter((job) => job.feature === feature && job.target === target).length;
      assert.deepEqual([count('explain-sentence'), count('translate'), count('more-examples')], [90, 72, 36], target);
      // Two new sentences for a phrase, and each is read.
      assert.ok(count('more-examples') * 2 >= TEST_LIMITS.minSamples, target);
      for (const source of LANGS.filter((lang) => lang !== target))
        assert.equal(
          jobs.filter((job) => job.feature === 'translate' && job.target === target && job.source === source).length,
          24,
        );
    }
  });

  it('never ask one thing twice', () => {
    assert.equal(new Set(jobs.map(nameOf)).size, jobs.length);
  });

  it('are shared by two models of one family, and one alone gets them all', () => {
    const [large, larger] = [pageJobsOf('google/gemma-4-26b-a4b-it'), pageJobsOf('google/gemma-4-31b-it')].map(
      (share) => share.map(nameOf),
    );
    assert.deepEqual([...(large ?? []), ...(larger ?? [])].toSorted(), jobs.map(nameOf).toSorted());
    assert.equal(pageJobsOf('anthropic/claude-sonnet-5.6').length, jobs.length);
  });
});
