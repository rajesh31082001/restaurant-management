import { BadRequestException } from '@nestjs/common';
import { ServiceRecoveryStatus } from '../../generated/prisma/client.js';

export interface FeedbackPolicyDecision {
  inviteToGoogleReview: boolean;
  googleReviewUrl: string | null;
  requiresServiceRecovery: boolean;
  initialRecoveryStatus: ServiceRecoveryStatus;
}

/**
 * Evaluates post-meal feedback under RestroManagement policy:
 * - Equal Google review invitation: every reviewer receives the exact same
 *   opportunity to leave an honest public review regardless of rating (no review gating).
 * - Private service recovery: negative ratings (<= lowRatingThreshold) trigger
 *   internal owner/manager recovery tracking and alerts without suppressing public reviews.
 */
export function evaluateFeedbackPolicy(params: {
  rating: number;
  lowRatingThreshold: number;
  googleReviewUrl: string | null;
}): FeedbackPolicyDecision {
  if (!Number.isInteger(params.rating) || params.rating < 1 || params.rating > 5) {
    throw new BadRequestException('Rating must be an integer between 1 and 5');
  }

  const normalizedUrl = params.googleReviewUrl?.trim() || null;
  const requiresServiceRecovery = params.rating <= params.lowRatingThreshold;

  return {
    inviteToGoogleReview: Boolean(normalizedUrl),
    googleReviewUrl: normalizedUrl,
    requiresServiceRecovery,
    initialRecoveryStatus: requiresServiceRecovery
      ? ServiceRecoveryStatus.PENDING
      : ServiceRecoveryStatus.NONE,
  };
}

export function assertValidRecoveryTransition(
  current: ServiceRecoveryStatus,
  next: ServiceRecoveryStatus,
): void {
  if (current === ServiceRecoveryStatus.NONE) {
    throw new BadRequestException(
      'Feedback record does not require service recovery',
    );
  }
  if (next === ServiceRecoveryStatus.NONE) {
    throw new BadRequestException(
      'Service recovery cannot transition back to NONE',
    );
  }
}
