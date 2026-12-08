"use client";
export default function PipelineError({reset}: {reset: () => void}) {
  return <div role="alert"><h2>Could not load your pipeline</h2><p>Your saved tasks have not been changed.</p><button onClick={reset}>Try again</button></div>;
}
