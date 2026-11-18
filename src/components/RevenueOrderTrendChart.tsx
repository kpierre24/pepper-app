import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { Order } from '../types';
import { getOrderBottleCount } from '../context/AppContext';
import { BarChart3, Plus } from 'lucide-react';

interface DailyTrendPoint {
  dateKey: string; // YYYY-MM-DD (local)
  shortLabel: string; // e.g. "Nov 15"
  weekdayLabel: string; // e.g. "Sun"
  fullLabel: string; // e.g. "Sun, Nov 15"
  revenue: number;
  orderCount: number;
  bottleCount: number;
  fulfilledCount: number;
}

interface RevenueOrderTrendChartProps {
  orders: Order[];
  onCreateOrder?: () => void;
}

function toLocalDateKey(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const RevenueOrderTrendChart: React.FC<RevenueOrderTrendChartProps> = ({
  orders,
  onCreateOrder,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(640);
  const [hoveredDay, setHoveredDay] = useState<DailyTrendPoint | null>(null);

  // Build 7-day rolling series anchored to local today
  const dailyData = useMemo<DailyTrendPoint[]>(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const points: DailyTrendPoint[] = [];
    const lookup = new Map<string, DailyTrendPoint>();

    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(today);
      d.setDate(today.getDate() - offset);
      const dateKey = toLocalDateKey(d);
      const point: DailyTrendPoint = {
        dateKey,
        shortLabel: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        weekdayLabel: d.toLocaleDateString('en-US', { weekday: 'short' }),
        fullLabel: d.toLocaleDateString('en-US', {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
        }),
        revenue: 0,
        orderCount: 0,
        bottleCount: 0,
        fulfilledCount: 0,
      };
      points.push(point);
      lookup.set(dateKey, point);
    }

    orders.forEach((order) => {
      if (order.status === 'cancelled') return;
      const created = new Date(order.createdAt);
      if (Number.isNaN(created.getTime())) return;
      const key = toLocalDateKey(created);
      const bucket = lookup.get(key);
      if (!bucket) return;

      bucket.revenue = Number((bucket.revenue + order.total).toFixed(2));
      bucket.orderCount += 1;
      bucket.bottleCount += getOrderBottleCount(order);
      if (order.status === 'fulfilled') {
        bucket.fulfilledCount += 1;
      }
    });

    return points;
  }, [orders]);

  const summary = useMemo(() => {
    const totalRevenue = dailyData.reduce((s, d) => s + d.revenue, 0);
    const totalOrders = dailyData.reduce((s, d) => s + d.orderCount, 0);
    const totalBottles = dailyData.reduce((s, d) => s + d.bottleCount, 0);
    const avgOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;
    return { totalRevenue, totalOrders, totalBottles, avgOrderValue };
  }, [dailyData]);

  // Observe container width for responsive D3 rendering
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.floor(el.getBoundingClientRect().width);
      if (next > 0) setContainerWidth(next);
    };

    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => updateWidth());
      ro.observe(el);
      return () => ro.disconnect();
    }

    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Render D3 chart
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const height = 270;
    const isCompact = containerWidth < 480;
    const margin = {
      top: 18,
      right: isCompact ? 38 : 48,
      bottom: 42,
      left: isCompact ? 48 : 58,
    };
    const innerWidth = Math.max(160, containerWidth - margin.left - margin.right);
    const innerHeight = height - margin.top - margin.bottom;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    svg
      .attr('viewBox', `0 0 ${containerWidth} ${height}`)
      .attr('width', containerWidth)
      .attr('height', height);

    // Subtle vertical bar gradient matching Renee's Artisanal warm amber palette
    const defs = svg.append('defs');
    const barGrad = defs
      .append('linearGradient')
      .attr('id', 'ra-revenue-bar-grad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');
    barGrad.append('stop').attr('offset', '0%').attr('stop-color', '#f59e0b');
    barGrad.append('stop').attr('offset', '100%').attr('stop-color', '#b45309');

    const g = svg
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    const x = d3
      .scaleBand<string>()
      .domain(dailyData.map((d) => d.dateKey))
      .range([0, innerWidth])
      .padding(0.34);

    const maxRevenue = d3.max(dailyData, (d) => d.revenue) || 0;
    const yRevenueMax = maxRevenue > 0 ? Math.ceil((maxRevenue * 1.18) / 10) * 10 : 100;
    const yRevenue = d3
      .scaleLinear()
      .domain([0, yRevenueMax])
      .nice()
      .range([innerHeight, 0]);

    const maxOrders = d3.max(dailyData, (d) => d.orderCount) || 0;
    const yOrdersMax = Math.max(4, Math.ceil(maxOrders * 1.25));
    const yOrders = d3
      .scaleLinear()
      .domain([0, yOrdersMax])
      .range([innerHeight, 0]);

    // Horizontal gridlines
    const yGrid = d3
      .axisLeft(yRevenue)
      .ticks(4)
      .tickSize(-innerWidth)
      .tickFormat(() => '');

    g.append('g')
      .attr('class', 'ra-grid')
      .call(yGrid)
      .call((grid) => {
        grid.select('.domain').remove();
        grid
          .selectAll('line')
          .attr('stroke', '#e7e5e4')
          .attr('stroke-dasharray', '3,3');
      });

    // Bottom X axis
    const xAxis = d3
      .axisBottom(x)
      .tickSizeOuter(0)
      .tickFormat((key) => {
        const found = dailyData.find((p) => p.dateKey === key);
        if (!found) return key;
        return isCompact ? found.weekdayLabel : `${found.weekdayLabel} ${found.shortLabel}`;
      });

    g.append('g')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(xAxis)
      .call((axis) => {
        axis.select('.domain').attr('stroke', '#d6d3d1');
        axis.selectAll('line').attr('stroke', '#d6d3d1');
        axis
          .selectAll('text')
          .attr('fill', '#57534e')
          .attr('font-size', '11px')
          .attr('font-weight', '600')
          .attr('dy', '0.9em');
      });

    // Left Y axis (Revenue $)
    const leftAxis = d3
      .axisLeft(yRevenue)
      .ticks(4)
      .tickSize(0)
      .tickFormat((v) => {
        const num = Number(v);
        return num >= 1000 ? `$${(num / 1000).toFixed(1)}k` : `$${num}`;
      });

    g.append('g')
      .call(leftAxis)
      .call((axis) => {
        axis.select('.domain').remove();
        axis
          .selectAll('text')
          .attr('fill', '#78350f')
          .attr('font-size', '11px')
          .attr('font-family', 'JetBrains Mono, monospace')
          .attr('dx', '-0.5em');
      });

    // Right Y axis (Order Volume)
    const rightTicks = Array.from(
      new Set(
        yOrders.ticks(4).map((t) => Math.round(t))
      )
    );
    const rightAxis = d3
      .axisRight(yOrders)
      .tickValues(rightTicks)
      .tickSize(0)
      .tickFormat((v) => `${Math.round(Number(v))}`);

    g.append('g')
      .attr('transform', `translate(${innerWidth},0)`)
      .call(rightAxis)
      .call((axis) => {
        axis.select('.domain').remove();
        axis
          .selectAll('text')
          .attr('fill', '#b91c1c')
          .attr('font-size', '11px')
          .attr('font-family', 'JetBrains Mono, monospace')
          .attr('dx', '0.5em');
      });

    // Hover highlight backdrop column
    const hoverGuide = g
      .append('rect')
      .attr('y', 0)
      .attr('height', innerHeight)
      .attr('fill', '#fef3c7')
      .attr('opacity', 0)
      .attr('rx', 6)
      .style('pointer-events', 'none');

    // Revenue Bars
    const bars = g
      .selectAll<SVGRectElement, DailyTrendPoint>('.ra-rev-bar')
      .data(dailyData)
      .enter()
      .append('rect')
      .attr('class', 'ra-rev-bar')
      .attr('x', (d) => x(d.dateKey) ?? 0)
      .attr('width', x.bandwidth())
      .attr('y', (d) => yRevenue(d.revenue))
      .attr('height', (d) => Math.max(0, innerHeight - yRevenue(d.revenue)))
      .attr('rx', 5)
      .attr('fill', 'url(#ra-revenue-bar-grad)')
      .attr('opacity', 0.9);

    // Order Volume Line
    const lineGen = d3
      .line<DailyTrendPoint>()
      .x((d) => (x(d.dateKey) ?? 0) + x.bandwidth() / 2)
      .y((d) => yOrders(d.orderCount))
      .curve(d3.curveMonotoneX);

    g.append('path')
      .datum(dailyData)
      .attr('fill', 'none')
      .attr('stroke', '#dc2626')
      .attr('stroke-width', 2.5)
      .attr('stroke-linecap', 'round')
      .attr('d', lineGen);

    // Order Volume Nodes
    const nodes = g
      .selectAll<SVGCircleElement, DailyTrendPoint>('.ra-order-dot')
      .data(dailyData)
      .enter()
      .append('circle')
      .attr('class', 'ra-order-dot')
      .attr('cx', (d) => (x(d.dateKey) ?? 0) + x.bandwidth() / 2)
      .attr('cy', (d) => yOrders(d.orderCount))
      .attr('r', 4.5)
      .attr('fill', '#ffffff')
      .attr('stroke', '#dc2626')
      .attr('stroke-width', 2.5);

    // Interactive column hit zones (desktop hover + keyboard/click accessibility)
    const step = x.step();
    const padOffset = (step - x.bandwidth()) / 2;

    g.selectAll<SVGRectElement, DailyTrendPoint>('.ra-hit-col')
      .data(dailyData)
      .enter()
      .append('rect')
      .attr('class', 'ra-hit-col')
      .attr('x', (d) => Math.max(0, (x(d.dateKey) ?? 0) - padOffset))
      .attr('y', 0)
      .attr('width', step)
      .attr('height', innerHeight)
      .attr('fill', 'transparent')
      .style('cursor', 'pointer')
      .on('mouseenter touchstart', function (_event, d) {
        const bx = x(d.dateKey) ?? 0;
        hoverGuide
          .attr('x', bx - 4)
          .attr('width', x.bandwidth() + 8)
          .attr('opacity', 0.55);
        bars.attr('opacity', (b) => (b.dateKey === d.dateKey ? 1 : 0.55));
        nodes.attr('r', (n) => (n.dateKey === d.dateKey ? 6.5 : 4.5));
        setHoveredDay(d);
      })
      .on('mouseleave', function () {
        hoverGuide.attr('opacity', 0);
        bars.attr('opacity', 0.9);
        nodes.attr('r', 4.5);
        setHoveredDay(null);
      });
  }, [dailyData, containerWidth]);

  const activePoint = hoveredDay || dailyData[dailyData.length - 1];

  return (
    <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-sm space-y-4">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2 bg-amber-50 text-amber-800 rounded-lg border border-amber-200/70">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-serif-brand text-lg font-bold text-stone-900">
              7-Day Revenue &amp; Order Volume Trends
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 mt-0.5">
              <span>{dailyData[0]?.shortLabel} – {dailyData[6]?.shortLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-numbers font-semibold text-stone-800">
                ${summary.totalRevenue.toFixed(2)} revenue
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-numbers font-semibold text-stone-800">
                {summary.totalOrders} {summary.totalOrders === 1 ? 'order' : 'orders'} ({summary.totalBottles} bottles)
              </span>
              {summary.totalOrders > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-numbers text-stone-600">
                    ${summary.avgOrderValue.toFixed(2)} avg order
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Legend & Active Day Readout */}
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-4 text-stone-600">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-3 h-3 rounded-xs bg-amber-600 inline-block" />
              Revenue ($)
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="inline-flex items-center">
                <span className="w-3 h-0.5 bg-red-600 inline-block" />
                <span className="w-2 h-2 rounded-full border-2 border-red-600 bg-white -ml-2 inline-block" />
                <span className="w-1.5 h-0.5 bg-red-600 inline-block" />
              </span>
              Orders (count)
            </span>
          </div>

          {activePoint && (
            <div className="px-3 py-1.5 rounded-lg bg-stone-50 border border-stone-200 font-mono-numbers tabular-nums text-xs text-stone-800 whitespace-nowrap">
              <span className="font-bold text-stone-900">{activePoint.fullLabel}:</span>{' '}
              <span className="text-amber-900 font-bold">${activePoint.revenue.toFixed(2)}</span>
              <span className="text-stone-400 mx-1.5">·</span>
              <span className="text-red-700 font-bold">
                {activePoint.orderCount} {activePoint.orderCount === 1 ? 'order' : 'orders'}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* D3 SVG Canvas */}
      <div ref={containerRef} className="w-full relative">
        <svg
          ref={svgRef}
          className="w-full h-[270px] block select-none overflow-visible"
          role="img"
          aria-label="Bar and line chart of total revenue and order volume over the past 7 days"
        />

        {summary.totalOrders === 0 && (
          <div className="mt-2 pt-3 border-t border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-stone-500">
            <span>
              No non-cancelled orders recorded in the last 7 days ({dailyData[0]?.shortLabel} – {dailyData[6]?.shortLabel}).
            </span>
            {onCreateOrder && (
              <button
                onClick={onCreateOrder}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-stone-900 hover:bg-black text-amber-100 rounded-lg font-semibold cursor-pointer self-start sm:self-auto transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Log First Order Today</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
