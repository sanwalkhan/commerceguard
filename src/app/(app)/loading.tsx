export default function Loading() {
  return (
    <div role="status" className="animate-pulse">
      <span className="sr-only">Loading</span>
      <div className="h-8 w-56 max-w-full rounded-md bg-raised" />
      <div className="mt-3 h-4 w-96 max-w-full rounded bg-raised" />
      <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]"><div className="h-72 rounded-lg bg-raised" /><div className="h-72 rounded-lg bg-raised max-xl:hidden" /></div>
    </div>
  );
}
