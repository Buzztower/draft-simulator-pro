/** A row of options where exactly one is on, such as the number of rounds. */
export function Choices<T extends string | number>(props: {
  legend: string;
  name: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-label font-medium text-secondary">{props.legend}</legend>
      <div className="flex">
        {props.options.map(({ value, label }) => (
          <label
            key={value}
            className="-ml-px flex min-h-11 flex-1 cursor-pointer items-center justify-center border border-border-strong text-label font-semibold transition-colors first:ml-0 first:rounded-l-sm last:rounded-r-sm hover:bg-hover has-checked:z-1 has-checked:border-primary has-checked:bg-primary has-checked:text-canvas has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-cyan"
          >
            <input
              type="radio"
              name={props.name}
              className="sr-only"
              checked={value === props.value}
              onChange={() => props.onChange(value)}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
