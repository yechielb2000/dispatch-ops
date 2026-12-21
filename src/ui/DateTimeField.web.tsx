import { Paragraph } from 'tamagui';

type DateTimeFieldProps = {
  label: string;
  date: string;
  time: string;
  onChange: (date: string, time: string) => void;
};

export function DateTimeField({ label, date, time, onChange }: DateTimeFieldProps) {
  const value = date && time ? `${date}T${time}` : '';

  return (
    <>
      <Paragraph>{label}</Paragraph>
      <input
        aria-label={label}
        dir="ltr"
        type="datetime-local"
        value={value}
        onChange={(event) => {
          const [selectedDate = '', selectedTime = ''] = event.currentTarget.value.split('T');
          onChange(selectedDate, selectedTime);
        }}
        style={{
          width: '100%',
          minHeight: 40,
          padding: 10,
          border: '1px solid #cbd5e1',
          borderRadius: 8,
          backgroundColor: 'white',
          color: '#0f172a',
          font: 'inherit',
        }}
      />
    </>
  );
}
