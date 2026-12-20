import { describe, expect, it } from 'vitest';
import { ServiceRecoveryStatus } from '../../generated/prisma/client.js';
import {
  assertValidRecoveryTransition,
  evaluateFeedbackPolicy,
} from './feedback-policy.js';

describe('feedback-policy (equal Google review invitation & service recovery)', () => {
  it('extends identical Google review invitation across ALL ratings 1 to 5 without selective gating', () => {
    const url = 'https://g.page/r/TestBistro/review';
    for (const rating of [1, 2, 3, 4, 5]) {
      const decision = evaluateFeedbackPolicy({
        rating,
        lowRatingThreshold: 3,
        googleReviewUrl: url,
      });
      expect(decision.inviteToGoogleReview).toBe(true);
      expect(decision.googleReviewUrl).toBe(url);
      if (rating <= 3) {
        expect(decision.requiresServiceRecovery).toBe(true);
        expect(decision.initialRecoveryStatus).toBe(
          ServiceRecoveryStatus.PENDING,
        );
      } else {
        expect(decision.requiresServiceRecovery).toBe(false);
        expect(decision.initialRecoveryStatus).toBe(ServiceRecoveryStatus.NONE);
      }
    }
  });

  it('validates rating bounds and recovery status transitions', () => {
    expect(() =>
      evaluateFeedbackPolicy({
        rating: 6,
        lowRatingThreshold: 3,
        googleReviewUrl: null,
      }),
    ).toThrow(/between 1 and 5/);

    expect(() =>
      assertValidRecoveryTransition(
        ServiceRecoveryStatus.NONE,
        ServiceRecoveryStatus.RESOLVED,
      ),
    ).toThrow(/does not require service recovery/);

    expect(() =>
      assertValidRecoveryTransition(
        ServiceRecoveryStatus.PENDING,
        ServiceRecoveryStatus.RESOLVED,
      ),
    ).not.toThrow();
  });
});
