import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Spinner, Text, XStack, YStack } from 'tamagui';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Input';
import { appTheme } from '../../ui/theme';
import { useAssistantChat } from './useAssistantChat';

interface AssistantDrawerProps {
  userId: string;
  isRtl: boolean;
}

export function AssistantDrawer({ userId, isRtl }: AssistantDrawerProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const {
    messages,
    isStreaming,
    activeToolName,
    pendingConfirmation,
    error,
    available,
    unavailableReason,
    sendMessage,
    abort,
    resetConversation,
    resolveConfirmation,
  } = useAssistantChat(userId);

  const handleSend = () => {
    if (!draft.trim() || isStreaming || !available) return;
    const text = draft;
    setDraft('');
    void sendMessage(text);
  };

  if (!open) {
    return (
      <YStack
        position="absolute"
        bottom={20}
        right={20}
        zIndex={1000}
      >
        <Button
          onPress={() => setOpen(true)}
          accessibilityLabel={t('assistant.openLabel')}
          icon={<Ionicons name="sparkles" size={18} color="#ffffff" />}
        >
          {t('assistant.button')}
        </Button>
      </YStack>
    );
  }

  return (
    <YStack
      position="absolute"
      top={16}
      bottom={16}
      right={16}
      width={400}
      maxWidth="92%"
      backgroundColor={appTheme.color.surface}
      borderColor={appTheme.color.border}
      borderWidth={1}
      borderRadius={appTheme.radius.card}
      zIndex={1000}
      overflow="hidden"
      style={{ boxShadow: '0 12px 32px rgba(15, 23, 42, 0.16)' }}
    >
      <XStack
        paddingHorizontal={16}
        paddingVertical={12}
        borderBottomWidth={1}
        borderBottomColor={appTheme.color.border}
        alignItems="center"
        justifyContent="space-between"
        backgroundColor={appTheme.color.sidebar}
      >
        <XStack alignItems="center" gap={8}>
          <Ionicons name="sparkles" size={18} color={appTheme.color.accent} />
          <Text fontWeight="700" fontSize={16} color={appTheme.color.heading}>
            {t('assistant.title')}
          </Text>
        </XStack>
        <XStack alignItems="center" gap={6}>
          <Button variant="outlined" size="$2" onPress={resetConversation}>
            {t('assistant.newChat')}
          </Button>
          <Button
            variant="outlined"
            size="$2"
            onPress={() => setOpen(false)}
            accessibilityLabel={t('assistant.closeLabel')}
            icon={<Ionicons name="close" size={18} color={appTheme.color.ink} />}
          />
        </XStack>
      </XStack>

      <ScrollView flex={1} padding={14} contentContainerStyle={{ gap: 10 }}>
        {!available ? (
          <YStack
            padding={12}
            borderRadius={appTheme.radius.control}
            backgroundColor={appTheme.color.canvas}
            borderWidth={1}
            borderColor={appTheme.color.border}
          >
            <Text color={appTheme.color.muted} fontSize={13}>
              {unavailableReason === 'MISSING_API_KEY'
                ? t('assistant.missingApiKey')
                : t('assistant.desktopOnly')}
            </Text>
          </YStack>
        ) : messages.length === 0 ? (
          <YStack padding={12} gap={6}>
            <Text color={appTheme.color.heading} fontWeight="600" fontSize={14}>
              {t('assistant.emptyTitle')}
            </Text>
            <Text color={appTheme.color.muted} fontSize={13}>
              {t('assistant.emptySubtitle')}
            </Text>
          </YStack>
        ) : (
          messages.map((msg) => (
            <YStack
              key={msg.id}
              alignSelf={msg.role === 'user' ? 'flex-end' : 'flex-start'}
              maxWidth="88%"
              paddingHorizontal={12}
              paddingVertical={8}
              borderRadius={appTheme.radius.control}
              backgroundColor={
                msg.role === 'user' ? appTheme.color.accent : appTheme.color.canvas
              }
              borderWidth={msg.role === 'user' ? 0 : 1}
              borderColor={appTheme.color.border}
            >
              <Text
                color={msg.role === 'user' ? '#ffffff' : appTheme.color.ink}
                fontSize={14}
                style={{ whiteSpace: 'pre-wrap' }}
              >
                {msg.content}
              </Text>
            </YStack>
          ))
        )}

        {isStreaming && (
          <XStack alignItems="center" gap={8} paddingVertical={4}>
            <Spinner size="small" color={appTheme.color.accent} />
            <Text color={appTheme.color.muted} fontSize={13}>
              {activeToolName ? t('assistant.executingTool') : t('assistant.thinking')}
            </Text>
          </XStack>
        )}

        {pendingConfirmation && (
          <YStack
            padding={12}
            borderRadius={appTheme.radius.control}
            borderWidth={1}
            borderColor={
              pendingConfirmation.request.risk === 'destructive'
                ? '#dc2626'
                : appTheme.color.accent
            }
            backgroundColor={appTheme.color.canvas}
            gap={8}
          >
            <Text fontWeight="700" fontSize={14} color={appTheme.color.heading}>
              {t('assistant.confirmationTitle')}
            </Text>
            <Text fontSize={13} color={appTheme.color.ink}>
              {pendingConfirmation.request.summary}
            </Text>
            <YStack gap={2}>
              {Object.entries(pendingConfirmation.request.details)
                .filter(([, value]) => value !== undefined && value !== '')
                .map(([key, value]) => (
                  <Text key={key} fontSize={12} color={appTheme.color.muted}>
                    {key}: {String(value)}
                  </Text>
                ))}
            </YStack>
            <XStack gap={8} justifyContent="flex-end">
              <Button variant="outlined" size="$2" onPress={() => resolveConfirmation(false)}>
                {t('assistant.cancel')}
              </Button>
              <Button size="$2" onPress={() => resolveConfirmation(true)}>
                {t('assistant.approve')}
              </Button>
            </XStack>
          </YStack>
        )}

        {error && (
          <YStack
            padding={10}
            borderRadius={appTheme.radius.control}
            backgroundColor="#fef2f2"
            borderWidth={1}
            borderColor="#fecaca"
          >
            <Text color="#b91c1c" fontSize={13}>
              {error}
            </Text>
          </YStack>
        )}
      </ScrollView>

      <XStack
        padding={12}
        gap={8}
        borderTopWidth={1}
        borderTopColor={appTheme.color.border}
        alignItems="center"
      >
        <Input
          flex={1}
          value={draft}
          onChangeText={setDraft}
          placeholder={t('assistant.placeholder')}
          disabled={!available || isStreaming}
          onSubmitEditing={handleSend}
        />
        {isStreaming ? (
          <Button variant="outlined" size="$3" onPress={abort}>
            {t('assistant.stop')}
          </Button>
        ) : (
          <Button
            size="$3"
            onPress={handleSend}
            disabled={!available || !draft.trim()}
            icon={<Ionicons name="send" size={16} color="#ffffff" />}
          />
        )}
      </XStack>
    </YStack>
  );
}
