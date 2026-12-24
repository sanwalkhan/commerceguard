export default function Loading() {
  return (
    <div role="status" className="animate-pulse">
      <span className="sr-only">Loading</span>
      <div className="h-7 w-52 rounded-md bg-panel" />
      <div className="mt-8 h-64 rounded-lg bg-panel" />
    </div>
  );
}
