import { useEffect, useState } from 'react';

type BenchmarkCategory = 'all' | 'thermal' | 'construction' | 'ownership';

interface ComparisonRow {
  id: string;
  category: Exclude<BenchmarkCategory, 'all'>;
  metric: string;
  condition: string;
  materialValue: string;
  genericInsulatedValue: string;
  singleWallValue: string;
}

const COMPARISON_ROWS: ComparisonRow[] = [
  {
    id: 'cold-24h',
    category: 'thermal',
    metric: '24-Hour Cold Retention',
    condition: '2°C initial water fill at 22°C ambient test',
    materialValue: '4°C after 24 hours',
    genericInsulatedValue: '11–14°C after 24 hours',
    singleWallValue: '21°C (ambient within 2h)',
  },
  {
    id: 'heat-12h',
    category: 'thermal',
    metric: '12-Hour Heat Retention',
    condition: '95°C initial water fill at 20°C ambient test',
    materialValue: '85°C after 12 hours',
    genericInsulatedValue: '62–68°C after 12 hours',
    singleWallValue: '24°C (ambient within 45m)',
  },
  {
    id: 'condensation',
    category: 'thermal',
    metric: 'Exterior Condensation',
    condition: 'Humid 80% RH trail & pack carry',
    materialValue: '0% exterior sweat',
    genericInsulatedValue: 'Slight collar moisture',
    singleWallValue: 'Heavy exterior sweating',
  },
  {
    id: 'vacuum-core',
    category: 'thermal',
    metric: 'Insulation Architecture',
    condition: 'Internal wall thermal barrier',
    materialValue: 'Copper-lined double-wall vacuum',
    genericInsulatedValue: 'Standard unlined air-gap vacuum',
    singleWallValue: 'None (single-wall shell)',
  },
  {
    id: 'temp-range',
    category: 'thermal',
    metric: 'Safe Beverage Thermal Range',
    condition: 'Iced backcountry carry to boiling brew',
    materialValue: '4°C – 95°C rated',
    genericInsulatedValue: '10°C – 80°C typical',
    singleWallValue: 'Cold / ambient liquids only',
  },
  {
    id: 'steel-grade',
    category: 'construction',
    metric: 'Alloy Specification',
    condition: 'Food-contact vessel wall metallurgy',
    materialValue: '18/8 (304) pro-grade stainless',
    genericInsulatedValue: 'Mixed 201 / 18/8 stainless',
    singleWallValue: 'Thin aluminum or 201 steel',
  },
  {
    id: 'empty-weight',
    category: 'construction',
    metric: 'Empty Weight (950 ml Class)',
    condition: 'Vessel + lid measured dry',
    materialValue: '520 g balanced wall',
    genericInsulatedValue: '570 – 620 g',
    singleWallValue: '210 g (dent-prone)',
  },
  {
    id: 'finish',
    category: 'construction',
    metric: 'Exterior Surface Finish',
    condition: 'Abrasion & wet-hand grip resistance',
    materialValue: 'Textured matte powder coat',
    genericInsulatedValue: 'Gloss spray paint (chip-prone)',
    singleWallValue: 'Bare or thin anodized coat',
  },
  {
    id: 'lid',
    category: 'construction',
    metric: 'Lid & Carry Engineering',
    condition: 'Seal pressure and trail attachment',
    materialValue: 'Dual-threaded leakproof chug + loop',
    genericInsulatedValue: 'Single-gasket screw cap',
    singleWallValue: 'Basic open-thread cap',
  },
  {
    id: 'taste',
    category: 'construction',
    metric: 'Interior Seam & Taste Neutrality',
    condition: 'Acidic citrus, coffee, and electrolyte use',
    materialValue: 'Electropolished, zero taste transfer',
    genericInsulatedValue: 'Visible weld seam',
    singleWallValue: 'Metallic taste / epoxy liner',
  },
  {
    id: 'warranty',
    category: 'ownership',
    metric: 'Warranty Coverage',
    condition: 'Vacuum seal & structural guarantee',
    materialValue: 'Lifetime replacement warranty',
    genericInsulatedValue: '1 – 2 year limited warranty',
    singleWallValue: '90-day or excluded',
  },
  {
    id: 'climate',
    category: 'ownership',
    metric: 'Sustainability & Certification',
    condition: 'Verified carbon footprint offset',
    materialValue: 'Climate Neutral certified',
    genericInsulatedValue: 'Unverified',
    singleWallValue: 'Unverified',
  },
  {
    id: 'care',
    category: 'ownership',
    metric: 'Cleaning & Gasket Service',
    condition: 'Deep sanitization & seal replacement',
    materialValue: 'Wide-mouth + removable silicone seal',
    genericInsulatedValue: 'Narrow neck / fixed gasket',
    singleWallValue: 'Standard neck, non-serviceable',
  },
];

const CATEGORY_TABS: { id: BenchmarkCategory; label: string }[] = [
  { id: 'all', label: 'All Metrics' },
  { id: 'thermal', label: 'Thermal' },
  { id: 'construction', label: 'Construction' },
  { id: 'ownership', label: 'Warranty & Care' },
];

interface ThermalComparisonModalProps {
  open: boolean;
  onClose: () => void;
  onSelectOrder: () => void;
}

export function ThermalComparisonModal({
  open,
  onClose,
  onSelectOrder,
}: ThermalComparisonModalProps) {
  const [category, setCategory] = useState<BenchmarkCategory>('all');

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  if (!open) return null;

  const visibleRows =
    category === 'all'
      ? COMPARISON_ROWS
      : COMPARISON_ROWS.filter((row) => row.category === category);

  return (
    <div
      className="comp-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="comp-modal-title"
      data-lenis-prevent=""
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="comp-modal-shell">
        <header className="comp-modal-header">
          <div className="container comp-modal-header-inner">
            <div className="comp-modal-heading-group">
              <h2 id="comp-modal-title" className="comp-modal-title">
                Thermal &amp; Structural Comparison
              </h2>
              <p className="comp-modal-sub">
                Material Flask (950 ml) benchmarked side-by-side against industry-standard generic metal bottles.
              </p>
            </div>

            <button
              type="button"
              className="icon-btn comp-modal-close"
              aria-label="Close comparison table"
              onClick={onClose}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 256 256"
                fill="none"
                aria-hidden="true"
              >
                <line
                  x1="200"
                  y1="56"
                  x2="56"
                  y2="200"
                  stroke="currentColor"
                  strokeWidth="20"
                  strokeLinecap="round"
                />
                <line
                  x1="200"
                  y1="200"
                  x2="56"
                  y2="56"
                  stroke="currentColor"
                  strokeWidth="20"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
        </header>

        <div className="container comp-modal-body">
          <div className="comp-summary-strip">
            <div className="comp-summary-item">
              <span className="comp-summary-value">4°C</span>
              <span className="comp-summary-label">24h Cold Retention</span>
            </div>
            <div className="comp-summary-item">
              <span className="comp-summary-value">85°C</span>
              <span className="comp-summary-label">12h Heat Retention</span>
            </div>
            <div className="comp-summary-item">
              <span className="comp-summary-value">520 g</span>
              <span className="comp-summary-label">18/8 Steel Empty Weight</span>
            </div>
          </div>

          <div className="comp-toolbar">
            <div
              className="segmented-control comp-filter-control"
              role="tablist"
              aria-label="Filter comparison metrics"
            >
              {CATEGORY_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={category === tab.id}
                  className={`seg-btn comp-filter-btn${
                    category === tab.id ? ' is-active' : ''
                  }`}
                  onClick={() => setCategory(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="comp-table-wrap">
            <table className="comp-table">
              <thead>
                <tr>
                  <th scope="col" className="comp-th-metric">
                    Performance Metric
                  </th>
                  <th scope="col" className="comp-th-material">
                    Material Flask
                  </th>
                  <th scope="col" className="comp-th-generic">
                    Generic Insulated Bottle
                  </th>
                  <th scope="col" className="comp-th-single">
                    Single-Wall Metal Bottle
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => (
                  <tr key={row.id}>
                    <th scope="row" className="comp-td-metric">
                      <span className="comp-metric-name">{row.metric}</span>
                      <span className="comp-metric-cond">{row.condition}</span>
                    </th>
                    <td className="comp-td-material">{row.materialValue}</td>
                    <td className="comp-td-generic">
                      {row.genericInsulatedValue}
                    </td>
                    <td className="comp-td-single">{row.singleWallValue}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="comp-modal-footer">
            <p className="comp-modal-note">
              Benchmarked in 20–22°C controlled lab conditions with 950 ml vessels sealed with standard caps.
            </p>
            <div className="comp-modal-actions">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onClose}
              >
                Back to Thermal
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onSelectOrder}
              >
                Configure Material Flask
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
