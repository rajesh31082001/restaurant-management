import { ExternalLink, Star } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { SheetDialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  submitCustomerFeedback,
  trackGoogleReviewClick,
} from '@/services/customer-api';
import type { FeedbackSubmissionResponse } from '@/types/customer';

interface CustomerFeedbackSheetProps {
  open: boolean;
  onClose: () => void;
  token: string;
  restaurantName: string;
}

export function CustomerFeedbackSheet({
  open,
  onClose,
  token,
  restaurantName,
}: CustomerFeedbackSheetProps) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FeedbackSubmissionResponse | null>(null);
  const [idempotencyKey] = useState(
    () => `fb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const response = await submitCustomerFeedback(token, {
        idempotencyKey,
        rating,
        ...(comment.trim() ? { comment: comment.trim() } : {}),
        ...(customerName.trim() ? { customerName: customerName.trim() } : {}),
      });
      setResult(response);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to submit feedback',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleReviewClick = async () => {
    if (!result?.googleReview.url) return;
    const targetUrl = result.googleReview.url;
    try {
      await trackGoogleReviewClick(token, result.feedback.id);
    } catch {
      // Non-blocking engagement tracking
    }
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <SheetDialog
      open={open}
      onClose={onClose}
      title={`Rate your meal at ${restaurantName}`}
    >
      {result ? (
        <div className="space-y-4 py-2 text-sm text-stone-700">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
            <p className="font-semibold">
              Thank you for sharing your {result.feedback.rating}/5 rating!
            </p>
            <p className="mt-1 text-xs text-emerald-800">
              Your feedback helps our kitchen and service team improve every
              visit.
            </p>
          </div>

          {result.googleReview.enabled && result.googleReview.url ? (
            <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-4">
              <p className="text-xs font-medium text-stone-700">
                {result.googleReview.invitationMessage ??
                  'Share your honest public review on Google:'}
              </p>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => void handleGoogleReviewClick()}
              >
                <ExternalLink className="mr-2 h-4 w-4" />
                Leave a Google Review
              </Button>
            </div>
          ) : null}

          <Button type="button" className="w-full" onClick={onClose}>
            Done
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <p className="mb-2 text-xs font-semibold text-stone-700">
              Overall Experience *
            </p>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  aria-label={`Rate ${star} stars`}
                  onClick={() => setRating(star)}
                  className="cursor-pointer rounded-lg p-1.5 hover:bg-stone-100"
                >
                  <Star
                    className={`h-7 w-7 ${
                      star <= rating
                        ? 'fill-amber-400 text-amber-500'
                        : 'text-stone-300'
                    }`}
                  />
                </button>
              ))}
              <span className="ml-2 text-xs font-semibold text-stone-600">
                {rating} / 5
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor="fb-name"
              className="mb-1 block text-xs font-semibold text-stone-700"
            >
              Your Name (optional)
            </label>
            <Input
              id="fb-name"
              placeholder="Aarav"
              maxLength={150}
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
            />
          </div>

          <div>
            <label
              htmlFor="fb-comment"
              className="mb-1 block text-xs font-semibold text-stone-700"
            >
              Comments (optional)
            </label>
            <textarea
              id="fb-comment"
              rows={3}
              maxLength={1000}
              placeholder="Tell us what you loved or how we can do better..."
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-orange-500 focus:outline-none"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </div>

          {error ? <p className="text-xs text-rose-600">{error}</p> : null}

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? 'Submitting...' : 'Submit Feedback'}
          </Button>
        </form>
      )}
    </SheetDialog>
  );
}
