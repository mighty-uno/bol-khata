import type { InsightAlert } from '../types/domain';
import type { LedgerEngine } from './ledgerEngine';

export interface InsightsConfig {
  warningAgingDays?: number; // default 14
  criticalAgingDays?: number; // default 21
}

/**
 * Deterministic post-transaction insights engine:
 * 1. Credit Aging Alert (>14 days warning, >21 days critical)
 * 2. Low Stock Alert (stockQty <= lowStockThreshold)
 */
export function runProactiveInsights(
  ledger: LedgerEngine,
  options?: InsightsConfig & { now?: Date },
): InsightAlert[] {
  const now = options?.now ?? new Date();
  const warningDays = options?.warningAgingDays ?? 14;
  const criticalDays = options?.criticalAgingDays ?? 21;
  const alerts: InsightAlert[] = [];

  // 1. Credit Aging Checks
  for (const customer of ledger.getCustomers()) {
    const balance = ledger.getCustomerBalance(customer.id);
    if (balance <= 0) continue;

    const daysOverdue = ledger.getOldestUnpaidUdharDays(customer.id, now);
    if (daysOverdue >= criticalDays) {
      const weeks = Math.max(3, Math.floor(daysOverdue / 7));
      const weekPhrase = weeks === 3 ? 'teen hafte' : `${weeks} hafte`;
      alerts.push({
        id: `aging_${customer.id}_${daysOverdue}`,
        kind: 'CREDIT_AGING',
        severity: 'CRITICAL',
        customerId: customer.id,
        title: `${customer.name}: ₹${balance.toLocaleString('en-IN')} (${daysOverdue} din se baaki)`,
        spokenMessage: `${customer.name} ka ${balance.toLocaleString('en-IN')} rupaye udhar ${weekPhrase} se badh raha hai.`,
        daysOverdue,
        amountDue: balance,
        createdAt: now.toISOString(),
      });
    } else if (daysOverdue >= warningDays) {
      alerts.push({
        id: `aging_${customer.id}_${daysOverdue}`,
        kind: 'CREDIT_AGING',
        severity: 'WARNING',
        customerId: customer.id,
        title: `${customer.name}: ₹${balance.toLocaleString('en-IN')} (${daysOverdue} din se baaki)`,
        spokenMessage: `${customer.name} ka ${balance.toLocaleString('en-IN')} rupaye udhar do hafte se baaki hai.`,
        daysOverdue,
        amountDue: balance,
        createdAt: now.toISOString(),
      });
    }
  }

  // 2. Low Stock Checks
  for (const product of ledger.getProducts()) {
    if (product.stockQty <= product.lowStockThreshold) {
      alerts.push({
        id: `stock_${product.id}_${product.stockQty}`,
        kind: 'LOW_STOCK',
        severity: product.stockQty <= Math.max(1, Math.floor(product.lowStockThreshold / 2)) ? 'CRITICAL' : 'WARNING',
        productId: product.id,
        title: `Low Stock: ${product.name} (${product.stockQty} ${product.unit} bacha)`,
        spokenMessage: `${product.name} ${product.stockQty} ${product.unit} bachi hai, kal tak khatam ho jayegi.`,
        remainingStock: product.stockQty,
        createdAt: now.toISOString(),
      });
    }
  }

  // Sort CRITICAL first
  return alerts.sort((a, b) => {
    const rank = { CRITICAL: 0, WARNING: 1, INFO: 2 };
    return rank[a.severity] - rank[b.severity];
  });
}
