function calcEMA(values, period) {
  if (values.length < period) return null;
  const k = 2 / (period + 1);
  let ema = values.slice(0, period).reduce((sum, v) => sum + v, 0) / period;
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
  }
  return ema;
}

export default async function handler() {
  try {
    const res = await fetch(
      "https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=60",
      {
        headers: {
          "User-Agent": "kalsh-btc-bot",
          "Accept": "application/json",
        },
      }
    );

    if (!res.ok) {
      return new Response(
        JSON.stringify({ error: "Coinbase fetch failed", status: res.status }),
        { status: 502, headers: { "content-type": "application/json" } }
      );
    }

    // Coinbase returns newest-first: [time, low, high, open, close, volume]
    const raw = await res.json();
    if (!Array.isArray(raw) || raw.length < 25) {
      return new Response(
        JSON.stringify({ error: "Not enough candle data" }),
        { status: 502, headers: { "content-type": "application/json" } }
      );
    }

    const candles = [...raw].reverse();
    const closes = candles.map((c) => Number(c[4]));
    const volumes = candles.map((c) => Number(c[5]));

    const ema9Prev = calcEMA(closes.slice(0, -1), 9);
    const ema21Prev = calcEMA(closes.slice(0, -1), 21);
    const ema9Curr = calcEMA(closes, 9);
    const ema21Curr = calcEMA(closes, 21);

    const latestVol = volumes[volumes.length - 1];
    const lookbackVols = volumes.slice(-21, -1);
    const avgVol =
      lookbackVols.reduce((sum, v) => sum + v, 0) / lookbackVols.length;
    const volRatio = avgVol > 0 ? latestVol / avgVol : 0;
    const volumeSpike = volRatio >= 1.5;

    const bullishCross =
      ema9Prev !== null &&
      ema21Prev !== null &&
      ema9Prev <= ema21Prev &&
      ema9Curr > ema21Curr;

    const bearishCross =
      ema9Prev !== null &&
      ema21Prev !== null &&
      ema9Prev >= ema21Prev &&
      ema9Curr < ema21Curr;

    let signal = "HOLD";
    if (bullishCross && volumeSpike) signal = "BUY_YES";
    else if (bearishCross && volumeSpike) signal = "BUY_NO";

    return new Response(
      JSON.stringify({
        pair: "BTC-USD",
        granularitySec: 60,
        timestamp: new Date(candles[candles.length - 1][0] * 1000).toISOString(),
        price: closes[closes.length - 1],
        ema9: Number(ema9Curr.toFixed(2)),
        ema21: Number(ema21Curr.toFixed(2)),
        volumeSpike,
        volRatio: Number(volRatio.toFixed(2)),
        bullishCross,
        bearishCross,
        signal,
      }),
      { headers: { "content-type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: "Unhandled error", details: String(err) }),
      { status: 500, headers: { "content-type": "application/json" } }
    );
  }
}
