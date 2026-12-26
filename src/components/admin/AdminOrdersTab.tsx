import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  Search,
} from 'lucide-react';
import {
  formatAdminDate,
  formatAdminMetricCurrency,
  type AdminUserRecord,
} from '../../lib/admin';
import {
  formatOrderRawLines,
  type CardOrder,
  type OrderStatus,
} from '../../lib/orders';

interface AdminOrdersTabProps {
  orders: CardOrder[];
  users: AdminUserRecord[];
  onChange: (next: CardOrder[]) => void;
  onUsersChange: (next: AdminUserRecord[]) => void;
}

export function AdminOrdersTab({
  orders,
  users,
}: AdminOrdersTabProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [copiedRaw, setCopiedRaw] = useState(false);

  const handleCopyRaw = async (text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedRaw(true);
      window.setTimeout(() => setCopiedRaw(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const userById = useMemo(() => {
    const map = new Map<string, AdminUserRecord>();
    for (const u of users) map.set(u.uid, u);
    return map;
  }, [users]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== 'All' && order.status !== statusFilter) return false;
      if (!q) return true;
      const owner = userById.get(order.ownerId);
      const haystack = [
        order.id,
        order.baseName,
        order.ownerId,
        order.status,
        owner?.username ?? '',
        owner?.email ?? '',
        ...order.bins,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [orders, search, statusFilter, userById]);

  const selectedOrder = selectedOrderId
    ? orders.find((o) => o.id === selectedOrderId) ?? null
    : null;

  const statusTextClass = (status: OrderStatus) => {
    if (status === 'Completed') return 'text-emerald-600 dark:text-emerald-400';
    if (status === 'Pending') return 'text-amber-600 dark:text-amber-400';
    return 'text-rose-600 dark:text-rose-400';
  };

  if (selectedOrder) {
    const rawText = formatOrderRawLines(selectedOrder);
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => {
            setSelectedOrderId(null);
            setCopiedRaw(false);
          }}
          className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Orders</span>
        </button>

        <div className="rounded-xl border border-zinc-200/80 bg-white p-5 dark:border-zinc-800/80 dark:bg-[#111114]">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-[14px] font-semibold text-zinc-950 dark:text-white">
              Raw Data
            </h2>
            <button
              type="button"
              onClick={() => void handleCopyRaw(rawText)}
              disabled={!rawText}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 text-[12px] font-medium text-zinc-700 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-[#18181c] dark:text-zinc-200 dark:hover:bg-[#222228]"
            >
              {copiedRaw ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>

          <pre className="rulf-scrollbar mt-3 max-h-[65vh] overflow-auto whitespace-pre-wrap break-all rounded-lg border border-zinc-200 bg-zinc-50 p-3.5 font-mono text-[12px] leading-relaxed text-zinc-800 select-all dark:border-zinc-800 dark:bg-[#0c0c0f] dark:text-zinc-200">
            {rawText || 'No raw data recorded for this order.'}
          </pre>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="relative w-full">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-400"
          aria-hidden="true"
        />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by order ID, username, base, or BIN..."
          className="h-10 w-full rounded-lg border border-zinc-200 bg-white pr-3 pl-10 text-[13px] text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-[#111114] dark:text-white dark:focus:border-zinc-600"
        />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(['All', 'Pending', 'Completed', 'Refunded'] as const).map((status) => {
          const active = statusFilter === status;
          return (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`h-8 cursor-pointer rounded-md px-3 text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-rose-700 text-white dark:bg-rose-600'
                  : 'border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-400 dark:hover:bg-[#18181d] dark:hover:text-zinc-200'
              }`}
            >
              {status}
            </button>
          );
        })}
      </div>

      <div className="overflow-hidden rounded-xl border border-zinc-200/80 bg-white dark:border-zinc-800/80 dark:bg-[#111114]">
        <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-2.5 text-[11.5px] font-medium text-zinc-500 dark:border-zinc-800/80 dark:text-zinc-400">
          <div className="flex items-center gap-6">
            <span className="w-16">$</span>
            <span>Order / Customer</span>
          </div>
          <span>Status</span>
        </div>

        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center text-[13.5px] text-zinc-500 dark:text-zinc-400">
            No orders match your filter.
          </div>
        ) : (
          <ul className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
            {filtered.map((order) => {
              const owner = userById.get(order.ownerId);
              return (
                <li key={order.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOrderId(order.id);
                      setCopiedRaw(false);
                    }}
                    className="flex w-full cursor-pointer items-center justify-between gap-4 px-4 py-3 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-[#16161b]"
                  >
                    <div className="flex min-w-0 items-center gap-6">
                      <span className="w-16 shrink-0 font-display text-[13.5px] font-bold tabular-nums text-zinc-950 dark:text-white">
                        {formatAdminMetricCurrency(order.totalAmount)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-zinc-950 dark:text-white">
                          @{owner?.username ?? 'user'}{' '}
                          <span className="font-mono text-[12px] font-normal text-zinc-500 dark:text-zinc-400">
                            {order.id.slice(0, 12)}
                          </span>
                        </p>
                        <p className="truncate text-[12px] text-zinc-500 tabular-nums dark:text-zinc-400">
                          {order.baseName || 'Card Order'} · {order.quantity} cards ·{' '}
                          {formatAdminDate(order.createdAt)}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`text-[12.5px] font-semibold ${statusTextClass(
                          order.status
                        )}`}
                      >
                        {order.status}
                      </span>
                      <ChevronRight
                        className="h-4 w-4 text-zinc-400 dark:text-zinc-500"
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
