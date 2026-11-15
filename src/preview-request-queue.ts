interface Job<T> {
 fetch: () => Promise<T>;
 resolve: (value: T) => void;
 reject: (reason: unknown) => void;
}

/** Per preview, not per server: another open note needn't wait for this one. */
export class PreviewRequestQueue<T> {
 private busy = false;
 private pending?: Job<T>;

 submit(fetch: () => Promise<T>): Promise<T> {
  this.clearPending();
  return new Promise((resolve, reject) => {
   const job = { fetch, resolve, reject };
   if (this.busy) this.pending = job;
   else void this.start(job);
  });
 }

 clearPending(): void {
  // Only unsent work can be dropped. A request already sent keeps its slot
  // until it settles, even if the user closes and immediately reopens.
  this.pending?.reject(new Error('Preview request superseded'));
  this.pending = undefined;
 }

 private async start(job: Job<T>): Promise<void> {
  this.busy = true;
  try { job.resolve(await job.fetch()); }
  catch (error) { job.reject(error); }
  finally {
   const next = this.pending;
   this.pending = undefined;
   if (next) void this.start(next);
   else this.busy = false;
  }
 }
}
