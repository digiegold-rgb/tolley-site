"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { z } from "zod";
const statsSchema = z.object({
  totalScans: z.number().finite(), completedScans: z.number().finite(), totalFunds: z.number().finite(),
  totalClaimableAmount: z.number().finite(), activeClaims: z.number().finite(),
  usage: z.object({fundScanUsed: z.number().finite(), fundScanLimit: z.number().finite()}),
});
const scansSchema = z.object({scans: z.array(z.object({
  id: z.string(), ownerName: z.string(), status: z.string(), totalFound: z.number().finite(),
  claimableAmount: z.number().finite(), createdAt: z.string(),
}))});
type Stats = z.infer<typeof statsSchema>;
type ScanSummary = z.infer<typeof scansSchema>["scans"][number];

export default function UnclaimedDashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [scans, setScans] = useState<ScanSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true); setError(""); setStats(null); setScans([]);
      try {
        const responses = await Promise.all(["/api/unclaimed/stats", "/api/unclaimed/scan?limit=10"].map(url => fetch(url, {signal: controller.signal, cache: "no-store"})));
        if (responses.some(r => r.status === 401)) throw new Error("Your session expired. Sign in again to view your unclaimed funds.");
        if (responses.some(r => r.status === 403)) throw new Error("Your T-Agent workspace is unavailable. Open Today to check your workspace, or retry here.");
        if (responses.some(r => !r.ok)) throw new Error("Could not load unclaimed funds. Please try again.");
        const [statsData, scansData] = await Promise.all(responses.map(r => r.json()));
        const parsedStats = statsSchema.safeParse(statsData), parsedScans = scansSchema.safeParse(scansData);
        if (!parsedStats.success || !parsedScans.success) throw new Error("Could not read the unclaimed funds response. Please try again.");
        if (!controller.signal.aborted) { setStats(parsedStats.data); setScans(parsedScans.data.scans); }
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load unclaimed funds. Please try again.");
      } finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  if (error) return <section role="alert" className="rounded-lg border border-red-200 bg-red-50 p-5 text-gray-900">
    <h2 className="font-semibold">Unclaimed funds could not load</h2><p className="mt-2">{error}</p>
    <div className="mt-4 flex flex-wrap gap-4"><button onClick={() => setAttempt(n => n + 1)} className="text-blue-700 underline">Try again</button><Link href="/leads" className="text-blue-700 underline">Open Today</Link><Link href="/login?callbackUrl=%2Fleads%2Funclaimed" className="text-blue-700 underline">Sign in again</Link></div>
  </section>;

  if (loading) {
    return (
      <div className="text-center py-12 text-gray-500">
        Loading dashboard...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Stats Cards */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatCard
            label="Total Scans"
            value={stats.totalScans}
          />
          <StatCard
            label="Funds Discovered"
            value={stats.totalFunds}
          />
          <StatCard
            label="Claimable Amount"
            value={`$${stats.totalClaimableAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}`}
            highlight
          />
          <StatCard
            label="Active Claims"
            value={stats.activeClaims}
          />
        </div>
      )}

      {/* Usage bar */}
      {stats && stats.usage.fundScanLimit > 0 && (
        <div className="bg-white rounded-lg border p-4">
          <div className="flex justify-between text-sm mb-1">
            <span className="text-gray-600">Monthly Scan Usage</span>
            <span className="font-medium">
              {stats.usage.fundScanUsed} / {stats.usage.fundScanLimit}
            </span>
          </div>
          <div className="w-full bg-gray-200 rounded-full h-2">
            <div
              className="bg-blue-600 h-2 rounded-full transition-all"
              style={{
                width: `${Math.min(
                  (stats.usage.fundScanUsed / stats.usage.fundScanLimit) * 100,
                  100
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex gap-3">
        <Link
          href="/leads/unclaimed/scan"
          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium"
        >
          New Scan
        </Link>
      </div>

      {/* Recent Scans */}
      <div>
        <h3 className="text-lg font-semibold text-gray-900 mb-3">
          Recent Scans
        </h3>
        {scans.length === 0 ? (
          <div className="text-center py-8 text-gray-500 bg-gray-50 rounded-lg">
            <p>No scans yet. Start your first unclaimed funds search.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {scans.map((scan) => (
              <Link
                key={scan.id}
                href={`/leads/unclaimed/scan/${scan.id}`}
                className="block bg-white rounded-lg border p-4 hover:shadow-sm transition-shadow"
              >
                <div className="flex justify-between items-center">
                  <div>
                    <span className="font-medium text-gray-900">
                      {scan.ownerName}
                    </span>
                    <span className="text-xs text-gray-500 ml-2">
                      {new Date(scan.createdAt).toLocaleDateString()}{" "}
                      {new Date(scan.createdAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    {scan.totalFound > 0 && (
                      <span className="text-sm text-green-700 font-medium">
                        {scan.totalFound} found &middot; $
                        {scan.claimableAmount.toLocaleString()}
                      </span>
                    )}
                    <StatusBadge status={scan.status} />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string | number;
  highlight?: boolean;
}) {
  return (
    <div className="bg-white rounded-lg border p-4">
      <p
        className={`text-2xl font-bold ${highlight ? "text-green-700" : "text-gray-900"}`}
      >
        {value}
      </p>
      <p className="text-xs text-gray-500 mt-1">{label}</p>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    pending: "bg-gray-100 text-gray-700",
    running: "bg-blue-100 text-blue-700",
    complete: "bg-green-100 text-green-700",
    partial: "bg-yellow-100 text-yellow-700",
    failed: "bg-red-100 text-red-700",
  };

  return (
    <span
      className={`px-2 py-0.5 rounded text-xs font-medium ${colors[status] || "bg-gray-100"}`}
    >
      {status}
    </span>
  );
}
