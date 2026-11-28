import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';

export interface TrackedOrder {
  id: number;
  totalPrice: number;
  status: string;
  createdAt: string;
  items: Array<{
    id: number;
    finish: string;
    size: string;
    unitPrice: number;
    qty: number;
  }>;
}

interface OrderTrackingCardProps {
  open: boolean;
  initialOrder: TrackedOrder | null;
  finishLabels: Record<string, string>;
  onOrderSynced: (order: TrackedOrder) => void;
}

const TRACKING_STAGES = [
  {
    key: 'Confirmed',
    label: 'Confirmed',
    detail: 'Order verified and queued',
  },
  {
    key: 'Packed',
    label: 'Packed',
    detail: 'Insulated vessel boxed and sealed',
  },
  {
    key: 'In Transit',
    label: 'In Transit',
    detail: 'Carrier en route to destination',
  },
  {
    key: 'Delivered',
    label: 'Delivered',
    detail: 'Arrived at your destination',
  },
] as const;

function formatOrderTimestamp(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return 'Just now';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function OrderTrackingCard({
  open,
  initialOrder,
  finishLabels,
  onOrderSynced,
}: OrderTrackingCardProps) {
  const { user, getIdToken } = useAuth();
  const [trackedOrder, setTrackedOrder] = useState<TrackedOrder | null>(
    initialOrder
  );
  const [streamState, setStreamState] = useState<'idle' | 'live' | 'error'>(
    'idle'
  );
  const [advancing, setAdvancing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const userUid = user?.uid ?? null;
  const getIdTokenRef = useRef(getIdToken);
  const onOrderSyncedRef = useRef(onOrderSynced);
  getIdTokenRef.current = getIdToken;
  onOrderSyncedRef.current = onOrderSynced;

  useEffect(() => {
    if (initialOrder) {
      setTrackedOrder(initialOrder);
    }
  }, [initialOrder]);

  useEffect(() => {
    if (!open || !userUid) {
      setStreamState('idle');
      return;
    }

    const controller = new AbortController();
    let active = true;

    const connectStream = async () => {
      try {
        const token = await getIdTokenRef.current();
        if (!token || !active) return;

        const response = await fetch('/api/orders/latest/stream', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          throw new Error('Unable to connect live tracking.');
        }

        if (active) {
          setStreamState('live');
          setActionError(null);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (active) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split('\n\n');
          buffer = events.pop() ?? '';

          for (const event of events) {
            const line = event
              .split('\n')
              .find((l) => l.startsWith('data: '));
            if (!line) continue;
            const jsonStr = line.slice(6).trim();
            if (!jsonStr) continue;

            const parsed = JSON.parse(jsonStr) as {
              order?: TrackedOrder | null;
              error?: string;
            };

            if (parsed.error) {
              setActionError(parsed.error);
              continue;
            }

            if (parsed.order !== undefined) {
              setTrackedOrder(parsed.order);
              if (parsed.order) {
                onOrderSyncedRef.current(parsed.order);
              }
            }
          }
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (active) {
          setStreamState('error');
        }
      }
    };

    void connectStream();

    return () => {
      active = false;
      controller.abort();
    };
  }, [open, userUid]);

  const handleAdvanceStatus = async () => {
    if (!trackedOrder || advancing) return;
    setAdvancing(true);
    setActionError(null);

    try {
      const token = await getIdToken();
      if (!token) throw new Error('Sign in required.');

      const response = await fetch(`/api/orders/${trackedOrder.id}/advance`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = (await response.json().catch(() => null)) as {
        order?: TrackedOrder;
        error?: string;
      } | null;

      if (!response.ok || !data?.order) {
        throw new Error(data?.error || 'Unable to update tracking status.');
      }

      setTrackedOrder(data.order);
      onOrderSynced(data.order);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update tracking status.'
      );
    } finally {
      setAdvancing(false);
    }
  };

  if (!trackedOrder) {
    return (
      <div className="tracking-empty">
        No active orders yet. Complete checkout to track your shipment live.
      </div>
    );
  }

  const stageIdxRaw = TRACKING_STAGES.findIndex(
    (s) => s.key === trackedOrder.status
  );
  const activeStageIdx = stageIdxRaw === -1 ? 0 : stageIdxRaw;
  const progressRatio = activeStageIdx / (TRACKING_STAGES.length - 1);
  const currentStage = TRACKING_STAGES[activeStageIdx];

  return (
    <div className="tracking-card" aria-label="Live order tracking">
      <div className="tracking-top">
        <div>
          <div className="tracking-order-title">
            Order #{trackedOrder.id}
          </div>
          <div className="tracking-order-date">
            {formatOrderTimestamp(trackedOrder.createdAt)} · ${trackedOrder.totalPrice}
          </div>
        </div>
        <div
          className={`tracking-live-status${
            streamState === 'live' ? ' is-live' : ''
          }`}
        >
          {streamState === 'live' && (
            <span className="tracking-live-dot" aria-hidden="true" />
          )}
          <span>
            {streamState === 'live'
              ? 'Live'
              : streamState === 'error'
                ? 'Offline'
                : 'Synced'}
          </span>
        </div>
      </div>

      <div className="tracking-rail-wrap">
        <div className="tracking-rail-bg" aria-hidden="true">
          <div
            className="tracking-rail-fill"
            style={{ transform: `scaleX(${progressRatio})` }}
          />
        </div>

        <ol className="tracking-steps">
          {TRACKING_STAGES.map((stage, idx) => {
            const isDone = idx < activeStageIdx;
            const isCurrent = idx === activeStageIdx;
            return (
              <li
                key={stage.key}
                className={`tracking-step${isDone ? ' is-done' : ''}${
                  isCurrent ? ' is-current' : ''
                }`}
                aria-current={isCurrent ? 'step' : undefined}
              >
                <span className="tracking-node" aria-hidden="true">
                  {isDone || (isCurrent && stage.key === 'Delivered') ? (
                    <svg
                      width="11"
                      height="11"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  ) : (
                    <span className="tracking-node-num">{idx + 1}</span>
                  )}
                </span>
                <span className="tracking-step-label">{stage.label}</span>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="tracking-status-detail">
        <span className="tracking-detail-label">{currentStage.label}:</span>{' '}
        <span>{currentStage.detail}</span>
      </div>

      <div className="tracking-items-line">
        {trackedOrder.items
          .map(
            (it) =>
              `${it.qty}× ${finishLabels[it.finish] ?? it.finish} (${it.size})`
          )
          .join(', ')}
      </div>

      {actionError && (
        <p className="tracking-error" role="alert">
          {actionError}
        </p>
      )}

      {activeStageIdx < TRACKING_STAGES.length - 1 && (
        <div className="tracking-actions">
          <button
            type="button"
            className="tracking-advance-btn"
            disabled={advancing}
            onClick={() => void handleAdvanceStatus()}
          >
            {advancing ? 'Updating…' : 'Advance Carrier Scan'}
          </button>
        </div>
      )}
    </div>
  );
}
