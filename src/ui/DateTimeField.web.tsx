import { Paragraph, YStack } from 'tamagui';
import { Button } from './Button';

type DateTimeFieldProps = {
  label: string;
  date: string;
  time: string;
  onChange: (date: string, time: string) => void;
};

export function DateTimeField({ label, date, time, onChange }: DateTimeFieldProps) {
  const value = date && time ? `${date}T${time}` : '';
  const displayValue = date && time
    ? `${new Intl.DateTimeFormat('he-IL', {
      timeZone: 'Asia/Jerusalem',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(`${date}T12:00:00.000Z`))} · ${time}`
    : 'בחירת מועד';

  return (
    <YStack gap="$2">
      <Paragraph textAlign="right" writingDirection="rtl">{label}</Paragraph>
      <YStack position="relative" width="100%">
        <Button
          theme="alt1"
          accessibilityLabel={`${label}: ${displayValue}`}
          aria-hidden
          direction="rtl"
          justifyContent="flex-start"
          width="100%"
          tabIndex={-1}
        >
          {displayValue}
        </Button>
        <input
          aria-label={`${label}: ${displayValue}`}
          dir="ltr"
          lang="he-IL"
          type="datetime-local"
          step={60}
          value={value}
          onClick={(event) => {
            const input = event.currentTarget;
            if (typeof input.showPicker === 'function') input.showPicker();
          }}
          onChange={(event) => {
            const [selectedDate = '', selectedTime = ''] = event.currentTarget.value.split('T');
            onChange(selectedDate, selectedTime);
          }}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            opacity: 0,
            cursor: 'pointer',
            zIndex: 1,
          }}
        />
      </YStack>
    </YStack>
  );
}
