import { RadioGroupItem } from "@/components/ui/radio-group";

/** `RadioGroup` 안의 카드형 선택지(제목 + 설명). 고른 카드는 테두리·배경으로 강조한다. */
export function RadioCardOption({
  value,
  label,
  description,
  checked,
  disabled = false,
}: {
  value: string;
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
}) {
  return (
    <label
      data-state={checked ? "checked" : "unchecked"}
      className="flex items-start gap-3 rounded-lg border border-border p-3 has-[:disabled]:opacity-60 data-[state=checked]:border-primary data-[state=checked]:bg-accent"
    >
      <RadioGroupItem value={value} disabled={disabled} className="mt-1" />
      <span className="grid gap-1">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-sm text-muted-foreground">{description}</span>
      </span>
    </label>
  );
}
