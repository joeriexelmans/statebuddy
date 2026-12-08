import { StoreItem } from "../serializer/serialize";

function stats(snapshot: Map<string, StoreItem>) {
  const rcFreq = new Map<number, number>();
  const lenFreq = new Map<number, number>();
  const dpFreq = new Map<number, number>();
  for (const storeItem of snapshot.values()) {
    rcFreq.set(storeItem.rc, (rcFreq.get(storeItem.rc) || 0) + 1);
    lenFreq.set(storeItem.bf.byteLength, (lenFreq.get(storeItem.bf.byteLength) || 0) + 1);
    dpFreq.set(storeItem.dp.length, (dpFreq.get(storeItem.dp.length) || 0) + 1);
  }
  return {rcFreq, lenFreq, dpFreq};
}

export function statsCSV(snapshot: Map<string, StoreItem>) {
  const sts = stats(snapshot);
  const rcBuckets = bucketsToCSV(pourIntoBuckets(sts.rcFreq, 1, 20));
  const dpBuckets = bucketsToCSV(pourIntoBuckets(sts.dpFreq, 1, 20));
  const lenBuckets = bucketsToCSV(pourIntoBuckets(sts.lenFreq, 500, 50000));
  return {rcBuckets, dpBuckets, lenBuckets};
}

function pourIntoBuckets(freqs: Map<number, number>, bucketSize: number, max: number) {
  const buckets = new Map<number,number>();
  for (let i=0; true; i+=1) {
    const bucket = i - (i % bucketSize);
    if (i % bucketSize === 0)
      buckets.set(bucket, 0);
    const hit = freqs.get(i)
    if (hit !== undefined) {
      buckets.set(bucket, buckets.get(bucket)! + hit);
    }
    if (i >= max) break;
  }
  for (const key of [...buckets.keys()].reverse()) {
    if (buckets.get(key) === 0) buckets.delete(key);
    else break;
  }
  return buckets;
}

function bucketsToCSV(buckets: Map<number,number>) {
  return [...buckets.entries()].map(([val,freq]) => `${val};${freq}`).join('\n');
}
