import { useState } from 'react';
import { Modal, Platform, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Button } from './Button';
import { Card, Paragraph, XStack, YStack } from 'tamagui';

type DateTimeFieldProps = {
  label: string;
  date: string;
  time: string;
  onChange: (date: string, time: string) => void;
};

const pad = (value: number) => String(value).padStart(2, '0');

const toDate = (date: string, time: string) => {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!dateMatch || !timeMatch) return new Date();

  const [, yearText, monthText, dayText] = dateMatch;
  const [, hourText, minuteText] = timeMatch;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const value = new Date(year, month - 1, day, Number(hourText), Number(minuteText));
  if (value.getFullYear() !== year || value.getMonth() !== month - 1 || value.getDate() !== day) {
    return new Date();
  }
  return value;
};

const toFields = (value: Date) => ({
  date: `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`,
  time: `${pad(value.getHours())}:${pad(value.getMinutes())}`,
});

export function DateTimeField({ label, date, time, onChange }: DateTimeFieldProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pendingValue, setPendingValue] = useState(() => toDate(date, time));
  const value = toDate(date, time);

  const openPicker = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode: 'date',
        onChange: (dateEvent, selectedDate) => {
          if (dateEvent.type !== 'set' || !selectedDate) return;

          DateTimePickerAndroid.open({
            value: selectedDate,
            mode: 'time',
            is24Hour: true,
            onChange: (timeEvent, selectedTime) => {
              if (timeEvent.type !== 'set' || !selectedTime) return;
              const fields = toFields(selectedTime);
              onChange(fields.date, fields.time);
            },
          });
        },
      });
      return;
    }

    setPendingValue(value);
    setPickerOpen(true);
  };

  const fields = toFields(value);
  const displayDate = new Intl.DateTimeFormat('he-IL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(value);

  return (
    <>
      <YStack gap="$2">
        <Paragraph>{label}</Paragraph>
        <Button
          theme="alt1"
          accessibilityLabel={`${label}: ${fields.date} ${fields.time}`}
          direction="rtl"
          justifyContent="flex-start"
          onPress={openPicker}
          width="100%"
        >
          {displayDate} · {fields.time}
        </Button>
      </YStack>
      {Platform.OS === 'ios' ? (
        <Modal transparent visible={pickerOpen} animationType="fade" onRequestClose={() => setPickerOpen(false)}>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: 'rgba(15,23,42,0.48)' }}>
            <Card elevate padding="$4" gap="$3" width="100%" maxWidth={420}>
              <XStack justifyContent="space-between" direction="rtl">
                <Button chromeless onPress={() => setPickerOpen(false)}>ביטול</Button>
                <Button theme="blue" onPress={() => {
                  const fields = toFields(pendingValue);
                  onChange(fields.date, fields.time);
                  setPickerOpen(false);
                }}>אישור</Button>
              </XStack>
              <DateTimePicker
                value={pendingValue}
                mode="datetime"
                display="spinner"
                locale="he-IL"
                is24Hour
                onChange={(event, selectedValue) => {
                  if (event.type === 'set' && selectedValue) setPendingValue(selectedValue);
                }}
              />
            </Card>
          </View>
        </Modal>
      ) : null}
    </>
  );
}
