import React, { useEffect, useRef, useState } from 'react';
import { createChart, ColorType, CandlestickSeries, LineSeries } from 'lightweight-charts';
import { Clock, CandlestickChart, Activity, ChevronDown, Check } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api, getMarketWebSocketUrl } from '../api/client';
import { localizeCrop } from '../data/translations';

const TIMEFRAME_CONFIG = {
  '1m': { label: '1 Minute', secondsPerBar: 60, totalBars: 50, volatility: 0.35 },
  '5m': { label: '5 Minutes', secondsPerBar: 300, totalBars: 50, volatility: 0.65 },
  '15m': { label: '15 Minutes', secondsPerBar: 900, totalBars: 50, volatility: 1.1 },
  '1h': { label: '1 Hour', secondsPerBar: 3600, totalBars: 50, volatility: 2.0 },
  '4h': { label: '4 Hours', secondsPerBar: 14400, totalBars: 45, volatility: 3.2 },
  '1D': { label: '1 Day', secondsPerBar: 86400, totalBars: 50, volatility: 4.5 },
  '1W': { label: '1 Week', secondsPerBar: 604800, totalBars: 48, volatility: 7.0 },
  '1M': { label: '1 Month', secondsPerBar: 2592000, totalBars: 36, volatility: 12.0 },
  '1Y': { label: '1 Year', secondsPerBar: 31536000, totalBars: 10, volatility: 18.0 },
};

function createSeededPRNG(seedStr) {
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash << 5) - hash + seedStr.charCodeAt(i);
    hash |= 0;
  }
  let s = Math.abs(hash) || 123456789;

  return function next() {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function getPersistentHistoricalCandles(cropName, timeframe, basePrice, region = '') {
  const config = TIMEFRAME_CONFIG[timeframe] || TIMEFRAME_CONFIG['1m'];
  const nowInSeconds = Math.floor(Date.now() / 1000);
  const currentBucketTime = Math.floor(nowInSeconds / config.secondsPerBar) * config.secondsPerBar;
  const regionTag = String(region || 'kolar').slice(0, 6);

  // Wipe legacy localStorage caches from previous version to avoid fixed epoch bugs
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith('lfmis_chart_') && !k.endsWith('_v4')) {
        localStorage.removeItem(k);
      }
    }
  } catch (e) {
    // ignore
  }

  const storageKey = `lfmis_chart_${regionTag.toLowerCase()}_${cropName.toLowerCase()}_${timeframe}_v4`;
  const saved = localStorage.getItem(storageKey);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const lastSavedTime = parsed[parsed.length - 1].time;
        if (Math.abs(currentBucketTime - lastSavedTime) <= config.secondsPerBar * 2) {
          return parsed;
        }
      }
    } catch (e) {
      // fallback
    }
  }

  const candles = [];
  const prng = createSeededPRNG(`krishi_${cropName}_${timeframe}_${regionTag}`);

  let currentPrice = basePrice;

  for (let i = config.totalBars; i >= 0; i--) {
    const time = currentBucketTime - i * config.secondsPerBar;
    const rnd = prng();
    const delta = (rnd - 0.49) * config.volatility;
    const open = Math.round(currentPrice * 100) / 100;
    const close = Math.round(Math.max(5, open + delta) * 100) / 100;
    const high = Math.round((Math.max(open, close) + prng() * (config.volatility * 0.45)) * 100) / 100;
    const low = Math.round((Math.max(4, Math.min(open, close) - prng() * (config.volatility * 0.45))) * 100) / 100;

    candles.push({ time, open, high, low, close });
    currentPrice = close;
  }

  try {
    localStorage.setItem(storageKey, JSON.stringify(candles));
  } catch (e) {
    // ignore
  }

  return candles;
}

const FALLBACK_BASE_PRICES = {
  Tomato: 32.5,
  Onion: 46.5,
  Rice: 58.2,
  Potato: 26.5,
  'Byadagi Chilli': 195.0,
  Capsicum: 52.0,
  Beans: 58.0,
  Cabbage: 22.0,
  Cauliflower: 34.0,
  Carrot: 44.0,
  Beetroot: 36.0,
  Brinjal: 30.0,
  Okra: 42.0,
  'Ridge Gourd': 38.0,
  'Bitter Gourd': 46.0,
  'Bottle Gourd': 26.0,
  Cucumber: 28.0,
  Drumstick: 64.0,
  Radish: 26.0,
  Pumpkin: 24.0,
  'Ash Gourd': 22.0,
  'Cluster Beans': 48.0,
  'Green Peas': 78.0,
  'Sweet Potato': 35.0,
  Spinach: 25.0,
  Coriander: 30.0,
  Garlic: 165.0,
  Ginger: 85.0,
  'Green Chilli': 52.0,
};

export const LiveCandlestickChart = ({
  cropName,
  region,
  isStreaming,
  onTickPrice,
  basePrice: propBasePrice,
}) => {
  const { theme, t, language } = useApp();
  const chartContainerRef = useRef(null);
  const chartRef = useRef(null);
  const seriesRef = useRef(null);

  const lastBarRef = useRef(null);
  const activeCropRef = useRef(cropName);
  activeCropRef.current = cropName;

  const [timeframe, setTimeframe] = useState('1m');
  const [chartType, setChartType] = useState('candle'); // 'candle' | 'line'
  const [tfMenuOpen, setTfMenuOpen] = useState(false);
  const tfDropdownRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (tfDropdownRef.current && !tfDropdownRef.current.contains(e.target)) {
        setTfMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const [ohlc, setOhlc] = useState({
    open: 0,
    high: 0,
    low: 0,
    close: 0,
    change: 0,
  });

  const getBasePrice = (crop) => {
    if (typeof propBasePrice === 'number' && propBasePrice > 0) {
      return propBasePrice;
    }
    return FALLBACK_BASE_PRICES[crop] || 32.5;
  };

  useEffect(() => {
    if (!chartContainerRef.current) return;

    if (chartRef.current) {
      chartRef.current.remove();
      chartRef.current = null;
    }

    const isSubDay = ['1m', '5m', '15m', '1h', '4h'].includes(timeframe);
    const basePrice = getBasePrice(cropName);

    const initialData = getPersistentHistoricalCandles(cropName, timeframe, basePrice, region);
    const latest = initialData[initialData.length - 1];
    lastBarRef.current = latest ? { ...latest } : null;

    const isMobile = window.innerWidth < 768;
    const chartHeight = isMobile ? 310 : 380;
    const isDark = theme === 'dark';

    const formatLocalTick = (timeVal, tickMarkType) => {
      const ts = typeof timeVal === 'number' ? timeVal : (timeVal && timeVal.timestamp ? timeVal.timestamp : Date.now() / 1000);
      const date = new Date(ts * 1000);
      
      if (tickMarkType === 0) { // Year
        return date.toLocaleDateString(undefined, { year: 'numeric' });
      } else if (tickMarkType === 1) { // Month
        return date.toLocaleDateString(undefined, { month: 'short' });
      } else if (tickMarkType === 2) { // DayOfMonth
        return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
      } else if (tickMarkType === 3) { // Time without seconds
        return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
      } else if (tickMarkType === 4) { // Time with seconds
        return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
      }
      return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
    };

    const formatCrosshairTime = (timeVal) => {
      const ts = typeof timeVal === 'number' ? timeVal : (timeVal && timeVal.timestamp ? timeVal.timestamp : Date.now() / 1000);
      const date = new Date(ts * 1000);
      return date.toLocaleString(undefined, {
        day: '2-digit',
        month: 'short',
        year: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    };

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#111a14' : '#ffffff' },
        textColor: isDark ? '#9ca3af' : '#5a6e60',
        fontSize: isMobile ? 12 : 13,
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      },
      localization: {
        locale: 'en-IN',
        timeFormatter: formatCrosshairTime,
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(30, 82, 53, 0.05)', style: 1 },
        horzLines: { color: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(30, 82, 53, 0.05)', style: 1 },
      },
      crosshair: {
        mode: 1,
        vertLine: {
          color: isDark ? 'rgba(52, 211, 153, 0.4)' : 'rgba(30, 82, 53, 0.35)',
          width: 1,
          style: 3,
          labelBackgroundColor: isDark ? '#065f46' : '#1e5235',
        },
        horzLine: {
          color: isDark ? 'rgba(52, 211, 153, 0.4)' : 'rgba(30, 82, 53, 0.35)',
          width: 1,
          style: 3,
          labelBackgroundColor: isDark ? '#065f46' : '#1e5235',
        },
      },
      rightPriceScale: {
        autoScale: true,
        borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(30, 82, 53, 0.12)',
        scaleMargins: {
          top: 0.15,
          bottom: 0.15,
        },
      },
      timeScale: {
        borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(30, 82, 53, 0.12)',
        timeVisible: isSubDay,
        secondsVisible: false,
        shiftVisibleRangeOnNewBar: true,
        tickMarkFormatter: formatLocalTick,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
      width: chartContainerRef.current.clientWidth,
      height: chartHeight,
    });

    let activeSeries;
    if (chartType === 'line') {
      const lineData = initialData.map((d) => ({ time: d.time, value: d.close }));
      activeSeries = chart.addSeries
        ? chart.addSeries(LineSeries, {
            color: '#10b981',
            lineWidth: 2,
            crosshairMarkerVisible: true,
            crosshairMarkerRadius: 4,
            crosshairMarkerBorderColor: '#ffffff',
            crosshairMarkerBackgroundColor: '#10b981',
            priceLineVisible: true,
            lastValueVisible: true,
          })
        : chart.addLineSeries({
            color: '#10b981',
            lineWidth: 2,
            crosshairMarkerVisible: true,
            crosshairMarkerRadius: 4,
            crosshairMarkerBorderColor: '#ffffff',
            crosshairMarkerBackgroundColor: '#10b981',
            priceLineVisible: true,
            lastValueVisible: true,
          });
      activeSeries.setData(lineData);
    } else {
      activeSeries = chart.addSeries
        ? chart.addSeries(CandlestickSeries, {
            upColor: '#26a69a',
            downColor: '#ef5350',
            borderVisible: false,
            wickUpColor: '#26a69a',
            wickDownColor: '#ef5350',
          })
        : chart.addCandlestickSeries({
            upColor: '#26a69a',
            downColor: '#ef5350',
            borderVisible: false,
            wickUpColor: '#26a69a',
            wickDownColor: '#ef5350',
          });
      activeSeries.setData(initialData);
    }

    if (latest) {
      setOhlc({
        open: latest.open,
        high: latest.high,
        low: latest.low,
        close: latest.close,
        change: Math.round((latest.close - latest.open) * 100) / 100,
      });
      if (onTickPrice) onTickPrice(latest.close);
    }

    chart.subscribeCrosshairMove((param) => {
      if (param.time) {
        const data = param.seriesData.get(activeSeries);
        if (data) {
          if (chartType === 'line') {
            const val = data.value !== undefined ? data.value : latest.close;
            setOhlc((prev) => ({
              open: prev.open,
              high: Math.max(prev.high, val),
              low: Math.min(prev.low, val),
              close: val,
              change: Math.round((val - prev.open) * 100) / 100,
            }));
          } else {
            setOhlc({
              open: data.open,
              high: data.high,
              low: data.low,
              close: data.close,
              change: Math.round((data.close - data.open) * 100) / 100,
            });
          }
        }
      } else if (lastBarRef.current) {
        const cur = lastBarRef.current;
        setOhlc({
          open: cur.open,
          high: cur.high,
          low: cur.low,
          close: cur.close,
          change: Math.round((cur.close - cur.open) * 100) / 100,
        });
      }
    });

    chart.timeScale().fitContent();

    chartRef.current = chart;
    seriesRef.current = activeSeries;

    let cancelled = false;
    api.getCandles(cropName, timeframe, region || '')
      .then((res) => {
        if (cancelled || !seriesRef.current || !Array.isArray(res.candles) || res.candles.length === 0) return;
        const candles = res.candles;
        const newest = candles[candles.length - 1];
        lastBarRef.current = { ...newest };

        if (chartType === 'line') {
          seriesRef.current.setData(candles.map((d) => ({ time: d.time, value: d.close })));
        } else {
          seriesRef.current.setData(candles);
        }
        chart.timeScale().fitContent();
        setOhlc({
          open: newest.open,
          high: newest.high,
          low: newest.low,
          close: newest.close,
          change: Math.round((newest.close - newest.open) * 100) / 100,
        });
        if (onTickPrice) onTickPrice(newest.close);
      })
      .catch(() => {
        // Fallback to locally generated seeded bars
      });

    const resizeObserver = new ResizeObserver((entries) => {
      if (!entries || entries.length === 0 || !chartRef.current) return;
      const { width } = entries[0].contentRect;
      const newHeight = window.innerWidth < 768 ? 310 : 380;
      chartRef.current.applyOptions({ width, height: newHeight });
    });

    resizeObserver.observe(chartContainerRef.current);

    return () => {
      cancelled = true;
      resizeObserver.disconnect();
      if (chartRef.current) {
        chartRef.current.remove();
        chartRef.current = null;
      }
    };
  }, [cropName, timeframe, chartType, theme, region, propBasePrice]);

  useEffect(() => {
    if (!isStreaming) return;

    const config = TIMEFRAME_CONFIG[timeframe] || TIMEFRAME_CONFIG['1m'];

    const applyPriceUpdate = (incomingPrice) => {
      if (!seriesRef.current || !lastBarRef.current) return;

      const current = lastBarRef.current;
      const nowInSeconds = Math.floor(Date.now() / 1000);
      const currentBarBucket = Math.floor(nowInSeconds / config.secondsPerBar) * config.secondsPerBar;

      const newClose = Math.round(Math.max(5, incomingPrice) * 100) / 100;
      let updatedCandle;

      if (currentBarBucket > current.time) {
        updatedCandle = {
          time: currentBarBucket,
          open: current.close,
          high: Math.round(Math.max(current.close, newClose) * 100) / 100,
          low: Math.round(Math.min(current.close, newClose) * 100) / 100,
          close: newClose,
        };
      } else {
        const newHigh = Math.round(Math.max(current.high, newClose) * 100) / 100;
        const newLow = Math.round(Math.min(current.low, newClose) * 100) / 100;
        updatedCandle = {
          time: current.time,
          open: current.open,
          high: newHigh,
          low: newLow,
          close: newClose,
        };
      }

      lastBarRef.current = updatedCandle;
      if (chartType === 'line') {
        seriesRef.current.update({ time: updatedCandle.time, value: updatedCandle.close });
      } else {
        seriesRef.current.update(updatedCandle);
      }

      setOhlc({
        open: updatedCandle.open,
        high: updatedCandle.high,
        low: updatedCandle.low,
        close: updatedCandle.close,
        change: Math.round((updatedCandle.close - updatedCandle.open) * 100) / 100,
      });

      if (onTickPrice) onTickPrice(newClose);
    };

    let fallbackInterval = null;
    const startFallback = () => {
      if (fallbackInterval) return;
      fallbackInterval = setInterval(() => {
        if (!lastBarRef.current) return;
        const delta = (Math.random() - 0.49) * 0.28;
        applyPriceUpdate(lastBarRef.current.close + delta);
      }, 2500);
    };

    let ws = null;
    let disposed = false;

    // Slight delay prevents React StrictMode dev double-mount from aborting a connecting socket
    const connectTimer = setTimeout(() => {
      if (disposed) return;
      const wsUrl = getMarketWebSocketUrl();
      if (!wsUrl) {
        startFallback();
        return;
      }
      try {
        ws = new WebSocket(wsUrl);
        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'ticks' && msg.ticks) {
              const tick = msg.ticks[activeCropRef.current];
              if (tick && lastBarRef.current) {
                if (typeof tick.deltaPercent === 'number') {
                  applyPriceUpdate(lastBarRef.current.close * (1 + tick.deltaPercent));
                } else if (typeof tick.price === 'number') {
                  applyPriceUpdate(tick.price);
                }
              }
            }
          } catch {
            // ignore malformed tick frames
          }
        };
        ws.onerror = () => startFallback();
        ws.onclose = () => {
          if (!disposed) startFallback();
        };
      } catch {
        startFallback();
      }
    }, 60);

    return () => {
      disposed = true;
      clearTimeout(connectTimer);
      if (ws) {
        ws.onclose = null;
        ws.onerror = null;
        if (ws.readyState === WebSocket.CONNECTING) {
          ws.onopen = () => ws.close();
        } else if (ws.readyState === WebSocket.OPEN) {
          ws.close();
        }
      }
      if (fallbackInterval) clearInterval(fallbackInterval);
    };
  }, [isStreaming, timeframe, chartType]);

  const isUp = ohlc.close >= ohlc.open;

  return (
    <div className="position-relative w-100">
      {/* TradingView Bar Stats Bar */}
      <div className="p-3 border-bottom bg-white bg-opacity-90" style={{ borderTopLeftRadius: '16px', borderTopRightRadius: '16px' }}>
        <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-3">
          {/* Top Row: Crop + OHLC Stats */}
          <div className="d-flex flex-wrap align-items-center gap-2 gap-sm-3 font-monospace" style={{ fontSize: '0.84rem' }}>
            <div className="fw-bold text-dark d-flex align-items-center gap-1" style={{ fontSize: '0.96rem' }}>
              <span>{localizeCrop(cropName, language)}</span>
              <span className="text-muted fw-normal" style={{ fontSize: '0.82rem' }}>({timeframe})</span>
            </div>

            <div className="d-flex align-items-center gap-2 gap-sm-3 flex-wrap">
              <span className="text-muted">O:<strong className="text-dark ms-1">{ohlc.open.toFixed(2)}</strong></span>
              <span className="text-success">H:<strong className="ms-1">{ohlc.high.toFixed(2)}</strong></span>
              <span className="text-danger">L:<strong className="ms-1">{ohlc.low.toFixed(2)}</strong></span>
              <span>C:<strong className={`ms-1 ${isUp ? 'text-success' : 'text-danger'}`}>{ohlc.close.toFixed(2)}</strong></span>
              <span className={`fw-semibold ${isUp ? 'text-success' : 'text-danger'}`} style={{ fontSize: '0.88rem' }}>
                {ohlc.change >= 0 ? `+${ohlc.change.toFixed(2)}` : ohlc.change.toFixed(2)}
              </span>
            </div>
          </div>

          {/* Chart Type Toggle & Single Timeframe Selector */}
          <div className="d-flex align-items-center gap-2 flex-wrap">
            {/* Chart Type Toggle (Candlestick vs Line) */}
            <div className="btn-group" role="group" aria-label="Chart Type">
              <button
                type="button"
                className={`btn btn-sm py-1 px-3 d-flex align-items-center gap-2 ${chartType === 'candle' ? 'btn-success fw-semibold text-white' : 'btn-light border text-muted'}`}
                style={{ fontSize: '0.86rem' }}
                onClick={() => setChartType('candle')}
                title={t.chartTypeCandles}
              >
                <CandlestickChart size={16} />
                <span>{t.chartTypeCandles}</span>
              </button>
              <button
                type="button"
                className={`btn btn-sm py-1 px-3 d-flex align-items-center gap-2 ${chartType === 'line' ? 'btn-success fw-semibold text-white' : 'btn-light border text-muted'}`}
                style={{ fontSize: '0.86rem' }}
                onClick={() => setChartType('line')}
                title={t.chartTypeLine}
              >
                <Activity size={16} />
                <span>{t.chartTypeLine}</span>
              </button>
            </div>

            {/* Custom Frosted Timeframe Dropdown */}
            <div className="position-relative" ref={tfDropdownRef}>
              <button
                type="button"
                className="btn btn-sm btn-glass-outline py-1 px-3 d-flex align-items-center gap-2 shadow-sm"
                style={{ fontSize: '0.86rem' }}
                onClick={() => setTfMenuOpen((prev) => !prev)}
                aria-expanded={tfMenuOpen}
              >
                <Clock size={15} className="text-success" />
                <span className="fw-semibold">{timeframe}</span>
                <ChevronDown size={14} className="text-muted" />
              </button>

              {tfMenuOpen && (
                <div
                  className="position-absolute end-0 mt-2 p-3 glass-panel shadow-lg"
                  style={{
                    width: '230px',
                    zIndex: 1060,
                    borderRadius: '14px',
                    backdropFilter: 'blur(20px)',
                    WebkitBackdropFilter: 'blur(20px)',
                  }}
                >
                  {[
                    { label: t.tfGroupMinute, items: ['1m', '5m', '15m'] },
                    { label: t.tfGroupHour, items: ['1h', '4h'] },
                    { label: t.tfGroupDayWeek, items: ['1D', '1W'] },
                    { label: t.tfGroupMonthYear, items: ['1M', '1Y'] },
                  ].map((group, idx) => (
                    <div key={group.label} className={idx > 0 ? 'mt-2 pt-2 border-top' : ''} style={{ borderColor: 'rgba(30, 82, 53, 0.12)' }}>
                      <div className="small text-muted fw-semibold mb-1" style={{ fontSize: '0.72rem', letterSpacing: '0.03em' }}>
                        {group.label}
                      </div>
                      <div className="d-flex flex-wrap gap-1">
                        {group.items.map((tf) => {
                          const active = timeframe === tf;
                          return (
                            <button
                              key={tf}
                              type="button"
                              onClick={() => {
                                setTimeframe(tf);
                                setTfMenuOpen(false);
                              }}
                              className={`btn btn-sm py-1 px-2 flex-fill d-flex align-items-center justify-content-center gap-1 ${
                                active ? 'btn-glass-primary' : 'btn-glass-outline'
                              }`}
                              style={{ fontSize: '0.8rem', minWidth: '52px' }}
                            >
                              <span>{tf}</span>
                              {active && <Check size={12} />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Candlestick Canvas Container */}
      <div
        ref={chartContainerRef}
        style={{ width: '100%', position: 'relative', borderBottomLeftRadius: '16px', borderBottomRightRadius: '16px', overflow: 'hidden' }}
      />
    </div>
  );
};
