import { Order } from '../types';

export function csvEscapeCell(val: string | number | boolean | undefined | null): string {
  if (val === undefined || val === null) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCSV(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | undefined | null)[][]
): void {
  const lines = [
    headers.map(csvEscapeCell).join(','),
    ...rows.map((row) => row.map(csvEscapeCell).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function buildWhatsAppOrderMessage(order: Order): string {
  const deliveryLabel =
    order.deliveryMethod === 'local_delivery'
      ? 'Local Delivery'
      : order.deliveryMethod === 'market_pickup'
      ? 'Market Pickup'
      : order.deliveryMethod === 'shipping'
      ? 'Shipping'
      : 'Pickup';

  const statusLabel =
    order.status === 'fulfilled'
      ? 'Delivered / Fulfilled'
      : order.status === 'ready'
      ? 'Ready for Dispatch'
      : order.status === 'in_production'
      ? 'Cooking in Small Batch'
      : order.status === 'cancelled'
      ? 'Cancelled'
      : 'Order Received';

  const paymentNote =
    order.paymentStatus === 'paid'
      ? 'Payment Status: Paid (Thank you!)'
      : order.paymentStatus === 'cod'
      ? `Payment Due on Delivery (${deliveryLabel}): $${order.total.toFixed(2)}`
      : `Balance Due: $${order.total.toFixed(2)}${
          order.dueDate ? ` (Target Date: ${order.dueDate})` : ''
        }`;

  const itemLines = order.items.map((item) => {
    if (item.isBundle && item.bundleComponents && item.bundleComponents.length > 0) {
      const compLots = item.bundleComponents
        .filter((bc) => bc.batchCode)
        .map((bc) => `${bc.productName.split(' ')[0]}:${bc.batchCode}`)
        .join(', ');
      const lotSuffix = compLots ? ` [Lots: ${compLots}]` : '';
      return `• ${item.quantity}x ${item.productName} (${item.bottleSize})${lotSuffix} — $${item.subtotal.toFixed(2)}`;
    }
    const lotSuffix = item.batchCode ? ` [Lot: ${item.batchCode}]` : '';
    return `• ${item.quantity}x ${item.productName} (${item.bottleSize})${lotSuffix} — $${item.subtotal.toFixed(2)}`;
  });

  const lines = [
    `Renee's Artisanal Pepper Sauce Co.`,
    `Order ${order.orderNumber} — ${order.customerName}`,
    `Status: ${statusLabel} (${deliveryLabel})`,
    order.batchCode ? `Batch Lot: ${order.batchCode}` : null,
    '',
    'Items:',
    ...itemLines,
    '',
    order.discount > 0 ? `Discount: -$${order.discount.toFixed(2)}` : null,
    order.deliveryFee > 0 ? `Delivery: $${order.deliveryFee.toFixed(2)}` : null,
    `Total: $${order.total.toFixed(2)}`,
    paymentNote,
    order.deliveryAddress ? `Delivery Address: ${order.deliveryAddress}` : null,
  ].filter((l): l is string => l !== null);

  return lines.join('\n');
}
