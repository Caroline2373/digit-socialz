export default function MoneyFlowSteps({ current = 1, finalLabel = "Done" }: { current?: 1|2|3; finalLabel?: string }) {
  const steps = ["Review", "PIN confirm", finalLabel];
  return (
    <ol className="money-flow" aria-label="Payment steps">
      {steps.map((label, i) => {
        const n = i + 1;
        const state = n < current ? "done" : n === current ? "current" : "todo";
        return (
          <li key={label} data-state={state} aria-current={state === "current" ? "step" : undefined}>
            <span aria-hidden="true">{state === "done" ? "✓" : n}</span>{label}
          </li>
        );
      })}
    </ol>
  );
}
