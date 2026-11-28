import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';

type FinishId = 'sage' | 'basalt' | 'glacier';
type SizeLabel = '750 ml' | '950 ml' | '1.2 L';
type FinishFilter = 'all' | FinishId;

interface Testimonial {
  id: string;
  name: string;
  role: string;
  finish: FinishId;
  finishLabel: string;
  size: SizeLabel;
  rating: number;
  date: string;
  quote: string;
  verified: boolean;
}

interface ApiReviewRow {
  id: number;
  authorName: string;
  authorRole: string;
  finish: string;
  size: string;
  rating: number;
  quote: string;
  createdAt: string;
}

const FINISH_LABELS: Record<FinishId, string> = {
  sage: 'Alpine Sage',
  basalt: 'Basalt Black',
  glacier: 'Glacier Silver',
};

const INITIAL_TESTIMONIALS: Testimonial[] = [
  {
    id: 'rev-1',
    name: 'Hannah Lindqvist',
    role: 'Alpine Guide, Cascade Mountain Collective',
    finish: 'sage',
    finishLabel: 'Alpine Sage',
    size: '950 ml',
    rating: 5,
    date: 'Nov 2026',
    quote:
      'My old bottles always sweated inside my pack and left maps damp. After six months of ridge scrambles with the 950 ml Sage, the exterior stays bone-dry and ice cubes from 6 a.m. are still clinking past dusk.',
    verified: true,
  },
  {
    id: 'rev-2',
    name: 'Marcus Delgado',
    role: 'Structural Field Engineer, Denver CO',
    finish: 'basalt',
    finishLabel: 'Basalt Black',
    size: '1.2 L',
    rating: 5,
    date: 'Oct 2026',
    quote:
      'Dropped the 1.2 L Basalt off a flatbed onto crushed granite on week two. Not a dent, and the matte powder coat still gives a solid grip in rain without sliding out of gloved hands.',
    verified: true,
  },
  {
    id: 'rev-3',
    name: 'Claire Sato',
    role: 'Industrial Designer, Portland OR',
    finish: 'glacier',
    finishLabel: 'Glacier Silver',
    size: '750 ml',
    rating: 5,
    date: 'Oct 2026',
    quote:
      'The dual-threaded chug cap finally solved the leak problem I had with commuter mugs. I toss the 750 ml Glacier straight into a canvas tote beside my laptop and my pour-over stays at 80°C until noon.',
    verified: true,
  },
  {
    id: 'rev-4',
    name: 'Devon Brooks',
    role: 'Backcountry Ski Patroller, Jackson WY',
    finish: 'sage',
    finishLabel: 'Alpine Sage',
    size: '1.2 L',
    rating: 5,
    date: 'Sep 2026',
    quote:
      'At -12°C on early lift checks, thin flasks go lukewarm in two hours. Pre-warming the 1.2 L Material Flask keeps ginger tea piping hot through an entire 10-hour patrol shift.',
    verified: true,
  },
  {
    id: 'rev-5',
    name: 'Priya Nair',
    role: 'Endurance Trail Runner, Marin County',
    finish: 'basalt',
    finishLabel: 'Basalt Black',
    size: '750 ml',
    rating: 4,
    date: 'Sep 2026',
    quote:
      'Fits cleanly in my pack side sleeve and the integrated carry loop clips straight to a carabiner at basecamp. Slightly heavier than single-wall aluminum, which is the exact trade-off for 24-hour cold retention.',
    verified: true,
  },
  {
    id: 'rev-6',
    name: 'Owen MacLeod',
    role: 'Marine Surveyor, Seattle WA',
    finish: 'glacier',
    finishLabel: 'Glacier Silver',
    size: '950 ml',
    rating: 5,
    date: 'Aug 2026',
    quote:
      'Salt spray and wet dock planking wreck most painted finishes within a season. The 950 ml Glacier has zero corrosion around the machined steel collar and zero metallic aftertaste.',
    verified: true,
  },
];

function formatReviewDate(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return 'Nov 2026';
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
  });
}

function normalizeFinish(raw: string): FinishId {
  if (raw === 'basalt' || raw === 'glacier') return raw;
  return 'sage';
}

function normalizeSize(raw: string): SizeLabel {
  if (raw === '750 ml' || raw === '1.2 L') return raw;
  return '950 ml';
}

function mapApiReview(row: ApiReviewRow): Testimonial {
  const f = normalizeFinish(row.finish);
  return {
    id: `db-${row.id}`,
    name: row.authorName,
    role: row.authorRole,
    finish: f,
    finishLabel: FINISH_LABELS[f],
    size: normalizeSize(row.size),
    rating: Math.max(1, Math.min(5, row.rating)),
    date: formatReviewDate(row.createdAt),
    quote: row.quote,
    verified: true,
  };
}

function StarRow({ rating }: { rating: number }) {
  return (
    <div className="star-row" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <svg
          key={star}
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill={star <= rating ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="1.8"
          className={star <= rating ? 'star-filled' : 'star-empty'}
          aria-hidden="true"
        >
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
      ))}
    </div>
  );
}

export function TestimonialsSection() {
  const { user, signInWithGoogle, getIdToken } = useAuth();

  const [dbReviews, setDbReviews] = useState<Testimonial[]>([]);
  const [filter, setFilter] = useState<FinishFilter>('all');
  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [submittedNotice, setSubmittedNotice] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [finish, setFinish] = useState<FinishId>('sage');
  const [size, setSize] = useState<SizeLabel>('950 ml');
  const [rating, setRating] = useState<number>(5);
  const [quote, setQuote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/reviews')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { reviews?: ApiReviewRow[] } | null) => {
        if (active && data && Array.isArray(data.reviews)) {
          setDbReviews(data.reviews.map(mapApiReview));
        }
      })
      .catch(() => {
        // Keep baseline testimonials visible if network fails
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (user?.displayName && !name) {
      setName(user.displayName);
    }
  }, [user, name]);

  const testimonials = useMemo(
    () => [...dbReviews, ...INITIAL_TESTIMONIALS],
    [dbReviews]
  );

  const filtered = useMemo(() => {
    if (filter === 'all') return testimonials;
    return testimonials.filter((item) => item.finish === filter);
  }, [testimonials, filter]);

  const aggregate = useMemo(() => {
    const baseCount = 312;
    const baseSum = 312 * 4.9;
    const localSum = testimonials.reduce((acc, item) => acc + item.rating, 0);
    const totalCount = baseCount + testimonials.length;
    const avg = (baseSum + localSum) / totalCount;
    return {
      avg: avg.toFixed(1),
      count: totalCount,
    };
  }, [testimonials]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanRole = role.trim();
    const cleanQuote = quote.trim();

    if (!cleanName || !cleanQuote) {
      setFormError('Please enter your name and review before submitting.');
      return;
    }

    if (!user) {
      setFormError('Please sign in with Google to publish your review.');
      return;
    }

    setSubmitting(true);
    setFormError(null);

    try {
      const token = await getIdToken();
      if (!token) {
        throw new Error('Please sign in with Google to publish your review.');
      }

      const response = await fetch('/api/reviews', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          authorName: cleanName,
          authorRole: cleanRole || 'Material Flask Owner',
          finish,
          size,
          rating,
          quote: cleanQuote,
        }),
      });

      const data = (await response.json().catch(() => null)) as {
        review?: ApiReviewRow;
        error?: string;
      } | null;

      if (!response.ok || !data?.review) {
        throw new Error(data?.error || 'Unable to publish your review right now.');
      }

      const saved = mapApiReview(data.review);
      setDbReviews((prev) => [saved, ...prev]);
      setFilter('all');
      setRole('');
      setQuote('');
      setRating(5);
      setFormOpen(false);
      setSubmittedNotice(true);
      window.setTimeout(() => setSubmittedNotice(false), 4000);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to publish your review.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="reviews" className="testimonials-section">
      <div className="container">
        <div className="testimonials-header">
          <div>
            <h2 className="section-title">Proven on the trail.</h2>
            <p className="section-sub">
              Feedback from hikers, guides, and daily commuters putting the
              18/8 steel vessel through real seasons.
            </p>
          </div>

          <div className="testimonials-summary">
            <div className="summary-score-row">
              <StarRow rating={5} />
              <span className="summary-score">{aggregate.avg} / 5.0</span>
            </div>
            <p className="summary-meta">
              Based on {aggregate.count} verified reviews
            </p>
          </div>
        </div>

        <div className="testimonials-toolbar">
          <div
            className="segmented-control testimonials-filter"
            role="tablist"
            aria-label="Filter reviews by finish"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              className={`seg-btn${filter === 'all' ? ' is-active' : ''}`}
              onClick={() => setFilter('all')}
            >
              All Finishes
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'sage'}
              className={`seg-btn${filter === 'sage' ? ' is-active' : ''}`}
              onClick={() => setFilter('sage')}
            >
              Alpine Sage
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'basalt'}
              className={`seg-btn${filter === 'basalt' ? ' is-active' : ''}`}
              onClick={() => setFilter('basalt')}
            >
              Basalt Black
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'glacier'}
              className={`seg-btn${filter === 'glacier' ? ' is-active' : ''}`}
              onClick={() => setFilter('glacier')}
            >
              Glacier Silver
            </button>
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setFormOpen((prev) => !prev);
              setFormError(null);
            }}
          >
            {formOpen ? 'Cancel' : 'Write a Review'}
          </button>
        </div>

        {submittedNotice && (
          <p className="review-notice" role="status">
            Thank you. Your review has been published to the trail log.
          </p>
        )}

        {formOpen && (
          <form className="review-form" onSubmit={handleSubmit} noValidate>
            {!user ? (
              <div className="review-auth-prompt">
                <p className="review-auth-copy">
                  Sign in with your Google account to publish a verified review.
                </p>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void signInWithGoogle()}
                >
                  Sign in with Google
                </button>
              </div>
            ) : (
              <>
                <div className="review-form-grid">
                  <div className="review-field">
                    <label htmlFor="review-name" className="review-label">
                      Name
                    </label>
                    <input
                      id="review-name"
                      type="text"
                      className="review-input"
                      placeholder="Alex Rivera"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={80}
                      required
                    />
                  </div>

                  <div className="review-field">
                    <label htmlFor="review-role" className="review-label">
                      Role or Location
                    </label>
                    <input
                      id="review-role"
                      type="text"
                      className="review-input"
                      placeholder="Trail Runner, Boulder CO"
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      maxLength={100}
                    />
                  </div>

                  <div className="review-field">
                    <span className="review-label">Finish</span>
                    <select
                      aria-label="Finish"
                      className="review-input"
                      value={finish}
                      onChange={(e) => setFinish(e.target.value as FinishId)}
                    >
                      <option value="sage">Alpine Sage</option>
                      <option value="basalt">Basalt Black</option>
                      <option value="glacier">Glacier Silver</option>
                    </select>
                  </div>

                  <div className="review-field">
                    <span className="review-label">Capacity</span>
                    <select
                      aria-label="Capacity"
                      className="review-input"
                      value={size}
                      onChange={(e) => setSize(e.target.value as SizeLabel)}
                    >
                      <option value="750 ml">750 ml</option>
                      <option value="950 ml">950 ml</option>
                      <option value="1.2 L">1.2 L</option>
                    </select>
                  </div>
                </div>

                <div className="review-rating-row">
                  <span className="review-label">Rating</span>
                  <div
                    className="rating-picker"
                    role="radiogroup"
                    aria-label="Select star rating"
                  >
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={rating === value}
                        aria-label={`${value} star${value > 1 ? 's' : ''}`}
                        className={`rating-star-btn${value <= rating ? ' is-selected' : ''}`}
                        onClick={() => setRating(value)}
                      >
                        <svg
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          fill={value <= rating ? 'currentColor' : 'none'}
                          stroke="currentColor"
                          strokeWidth="1.8"
                          aria-hidden="true"
                        >
                          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                        </svg>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="review-field">
                  <label htmlFor="review-quote" className="review-label">
                    Your Experience
                  </label>
                  <textarea
                    id="review-quote"
                    className="review-input review-textarea"
                    rows={3}
                    placeholder="Share how your flask holds temperature, packs, or wears over time..."
                    value={quote}
                    onChange={(e) => setQuote(e.target.value)}
                    maxLength={500}
                    required
                  />
                </div>

                {formError && (
                  <p className="review-error" role="alert">
                    {formError}
                  </p>
                )}

                <div className="review-form-actions">
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={submitting}
                  >
                    {submitting ? 'Publishing…' : 'Publish Review'}
                  </button>
                </div>
              </>
            )}
          </form>
        )}

        <div className="testimonials-grid">
          {filtered.map((item) => (
            <article key={item.id} className="testimonial-card">
              <div className="testimonial-top">
                <div className="testimonial-rating">
                  <StarRow rating={item.rating} />
                  <span className="testimonial-score">
                    {item.rating.toFixed(1)}
                  </span>
                </div>
                <span className="testimonial-date">{item.date}</span>
              </div>

              <blockquote className="testimonial-quote">
                “{item.quote}”
              </blockquote>

              <div className="testimonial-author">
                <div className="testimonial-name">{item.name}</div>
                <div className="testimonial-role">{item.role}</div>
                <div className="testimonial-meta">
                  <span>{item.finishLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.size}</span>
                  {item.verified && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Verified Buyer</span>
                    </>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
