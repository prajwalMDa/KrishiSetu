import React, { useState, useEffect } from 'react';
import { Radio, MapPin, Sprout } from 'lucide-react';
import { KARNATAKA_MANDI_CATALOG, KARNATAKA_MARKET_SUMMARIES, KARNATAKA_REGIONS } from '../data/mockData';
import { LiveCandlestickChart } from '../components/LiveCandlestickChart';
import { useApp } from '../context/AppContext';
import { api } from '../api/client';
import { localizeCrop, localizeSupplyStatus } from '../data/translations';

export const MarketAnalyticsPage = () => {
  const { t, language } = useApp();
  const [regions, setRegions] = useState(KARNATAKA_REGIONS);
  const [selectedRegion, setSelectedRegion] = useState(KARNATAKA_REGIONS[0]);
  const [summaries, setSummaries] = useState(KARNATAKA_MARKET_SUMMARIES);
  const [selectedCrop, setSelectedCrop] = useState(KARNATAKA_MARKET_SUMMARIES[0].cropName);
  const [isStreaming, setIsStreaming] = useState(true);
  const [livePrice, setLivePrice] = useState(KARNATAKA_MARKET_SUMMARIES[0].currentAvgPrice);

  useEffect(() => {
    let active = true;
    const localMandiList = KARNATAKA_MANDI_CATALOG[selectedRegion] || KARNATAKA_MARKET_SUMMARIES;
    setSummaries(localMandiList);
    setSelectedCrop((prev) =>
      localMandiList.some((item) => item.cropName.toLowerCase() === prev.toLowerCase())
        ? prev
        : localMandiList[0].cropName
    );

    api.getBenchmarks(selectedRegion)
      .then((res) => {
        if (!active) return;
        if (Array.isArray(res.regions) && res.regions.length > 0) {
          setRegions(res.regions);
        }
        if (Array.isArray(res.summaries) && res.summaries.length > 0) {
          setSummaries(res.summaries);
          setSelectedCrop((prev) =>
            res.summaries.some((item) => item.cropName.toLowerCase() === prev.toLowerCase())
              ? prev
              : res.summaries[0].cropName
          );
        }
      })
      .catch(() => {
        // Fallback to local mandi catalog
      });
    return () => {
      active = false;
    };
  }, [selectedRegion]);

  const summary =
    summaries.find(
      (s) => s.cropName.toLowerCase() === selectedCrop.toLowerCase()
    ) || summaries[0];

  useEffect(() => {
    if (summary && typeof summary.currentAvgPrice === 'number') {
      setLivePrice(summary.currentAvgPrice);
    }
  }, [selectedCrop, selectedRegion, summary?.currentAvgPrice]);

  return (
    <div className="container py-3 py-md-4">
      {/* Unified Top Header & Controls Bar */}
      <div className="glass-panel p-3 p-md-4 mb-3 mb-md-4">
        <div
          className="d-flex flex-wrap justify-content-between align-items-start gap-3 pb-3 border-bottom"
          style={{ borderColor: 'var(--glass-border-darker)' }}
        >
          <div>
            <h1 className="h4 fw-bold mb-2" style={{ color: 'var(--color-primary-dark)' }}>
              {t.analyticsHeaderTitle}
            </h1>
            <div className="d-flex align-items-center gap-3 flex-wrap">
              <span className="h4 fw-bold text-success mb-0">
                ₹{livePrice.toFixed(2)} <small className="fs-6 text-muted fw-normal">/{summary.unit}</small>
              </span>
              <span className={`small fw-semibold ${summary.weeklyTrendPercent < 0 ? 'text-success' : 'text-danger'}`}>
                {summary.weeklyTrendPercent > 0 ? `+${summary.weeklyTrendPercent}%` : `${summary.weeklyTrendPercent}%`} ({t.weeklyTrend})
              </span>
              <span className="small text-muted">
                • {localizeCrop(selectedCrop, language)} ({localizeSupplyStatus(summary.demandStatus, language)})
              </span>
            </div>
          </div>

          <button
            onClick={() => setIsStreaming(!isStreaming)}
            className={`btn btn-sm ${isStreaming ? 'btn-glass-primary' : 'btn-glass-outline'} d-flex align-items-center gap-2 px-3 py-2`}
          >
            <Radio size={15} className={isStreaming ? 'text-warning' : 'text-muted'} />
            {isStreaming ? t.streamingLive : t.paused}
          </button>
        </div>

        <div className="row g-3 pt-3">
          <div className="col-12 col-md-7">
            <label className="form-label small text-muted fw-semibold mb-1 d-flex align-items-center gap-1">
              <MapPin size={14} className="text-success flex-shrink-0" />
              <span>{t.selectedYardLabel}</span>
            </label>
            <select
              className="form-select glass-input fw-semibold"
              value={selectedRegion}
              onChange={(e) => setSelectedRegion(e.target.value)}
              aria-label={t.selectedYardLabel}
            >
              {regions.map((region) => (
                <option key={region} value={region}>
                  {region}
                </option>
              ))}
            </select>
          </div>

          <div className="col-12 col-md-5">
            <label className="form-label small text-muted fw-semibold mb-1 d-flex align-items-center gap-1">
              <Sprout size={14} className="text-success flex-shrink-0" />
              <span>{t.availableInMandiLabel} ({summaries.length})</span>
            </label>
            <select
              className="form-select glass-input fw-semibold"
              value={selectedCrop}
              onChange={(e) => setSelectedCrop(e.target.value)}
              aria-label={t.selectVegetableLabel}
            >
              {summaries.map((item) => (
                <option key={item.cropName} value={item.cropName}>
                  {localizeCrop(item.cropName, language)} — ₹{item.currentAvgPrice}/{item.unit}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Full-Width TradingView Chart */}
      <div className="glass-panel mb-4">
        <LiveCandlestickChart
          cropName={selectedCrop}
          region={selectedRegion}
          isStreaming={isStreaming}
          onTickPrice={setLivePrice}
          basePrice={summary?.currentAvgPrice}
        />
      </div>

      {/* Clean Benchmark Table (Desktop & Tablet only; mobile keeps focused live candlestick view) */}
      <div className="glass-panel p-3 p-md-4 d-none d-md-block">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <h5 className="fw-bold mb-0" style={{ color: 'var(--color-primary-dark)' }}>
            {t.benchmarkTableTitle} ({summaries.length})
          </h5>
          <span className="small text-muted fw-semibold">{selectedRegion}</span>
        </div>
        <div className="table-responsive">
          <table className="table table-glass align-middle mb-0">
            <thead>
              <tr>
                <th>{t.colCropName}</th>
                <th>{t.colApmcAvg}</th>
                <th>{t.colWeeklyTrend}</th>
                <th>{t.colSupplyStatus}</th>
                <th>{t.colPrimaryYard}</th>
                <th>{t.colAction}</th>
              </tr>
            </thead>
            <tbody>
              {summaries.map((item) => (
                <tr key={item.cropName}>
                  <td className="fw-bold" style={{ color: 'var(--color-primary-dark)' }}>{localizeCrop(item.cropName, language)}</td>
                  <td className="fw-semibold">₹{item.currentAvgPrice} / {item.unit}</td>
                  <td>
                    <span className={`fw-semibold ${item.weeklyTrendPercent < 0 ? 'text-success' : 'text-danger'}`}>
                      {item.weeklyTrendPercent > 0 ? `+${item.weeklyTrendPercent}%` : `${item.weeklyTrendPercent}%`}
                    </span>
                  </td>
                  <td>
                    <span className={`fw-semibold ${item.demandStatus === 'Surplus' ? 'text-success' : 'text-warning'}`}>
                      {localizeSupplyStatus(item.demandStatus, language)}
                    </span>
                  </td>
                  <td>{item.topRegion}</td>
                  <td>
                    <button
                      className="btn btn-glass-outline btn-sm py-0 px-2"
                      onClick={() => setSelectedCrop(item.cropName)}
                    >
                      {t.streamCandlesBtn}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
