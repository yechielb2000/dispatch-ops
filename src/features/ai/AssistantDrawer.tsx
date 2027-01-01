import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { ScrollView, Spinner, Text, XStack, YStack } from 'tamagui';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Input';
import { appTheme } from '../../ui/theme';
import { useAssistantChat } from './useAssistantChat';

const MIN_DRAWER_WIDTH = 280;
const MAX_DRAWER_WIDTH = 560;
const CLOSED_RAIL_WIDTH = 68;
const MIN_CONTENT_WIDTH = 360;

interface AssistantDrawerProps {
  userId: string;
  isRtl: boolean;
}

export function AssistantDrawer({ userId, isRtl }: AssistantDrawerProps) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [savedWidth, setSavedWidth] = useState(400);
  const [draft, setDraft] = useState('');
  const { width: windowWidth } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const inFlow = windowWidth >= 900;
  const maxDrawerWidth = Math.max(
    MIN_DRAWER_WIDTH,
    Math.min(MAX_DRAWER_WIDTH, windowWidth - MIN_CONTENT_WIDTH - CLOSED_RAIL_WIDTH),
  );
  const drawerWidth = useSharedValue(savedWidth);
  const translateX = useSharedValue(0);
  const resizeStartWidth = useSharedValue(savedWidth);

  useEffect(() => {
    drawerWidth.set(Math.min(savedWidth, maxDrawerWidth));
  }, [drawerWidth, maxDrawerWidth, savedWidth]);

  const panelStyle = useAnimatedStyle(() => ({
    width: drawerWidth.get(),
    opacity: interpolate(
      drawerWidth.get(),
      [CLOSED_RAIL_WIDTH, MIN_DRAWER_WIDTH],
      [0, 1],
      Extrapolation.CLAMP,
    ),
    transform: [{ translateX: translateX.get() }],
  }));

  const saveWidth = (nextWidth: number) => setSavedWidth(nextWidth);
  const finishClose = () => setOpen(false);

  const resizeGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-4, 4])
        .onStart(() => {
          resizeStartWidth.set(drawerWidth.get());
        })
        .onUpdate((event) => {
          drawerWidth.set(
            Math.max(
              MIN_DRAWER_WIDTH,
              Math.min(maxDrawerWidth, resizeStartWidth.get() - event.translationX),
            ),
          );
        })
        .onEnd(() => {
          scheduleOnRN(saveWidth, drawerWidth.get());
        }),
    [drawerWidth, maxDrawerWidth, resizeStartWidth],
  );

  const openAssistant = () => {
    const targetWidth = Math.min(savedWidth, maxDrawerWidth);
    if (reducedMotion) {
      drawerWidth.set(targetWidth);
      translateX.set(0);
      setOpen(true);
      return;
    }

    drawerWidth.set(CLOSED_RAIL_WIDTH);
    translateX.set(targetWidth);
    setOpen(true);
    requestAnimationFrame(() => {
      drawerWidth.set(withSpring(targetWidth, { duration: 300, dampingRatio: 0.8 }));
      translateX.set(withSpring(0, { duration: 300, dampingRatio: 0.8 }));
    });
  };

  const closeAssistant = () => {
    if (reducedMotion) {
      drawerWidth.set(CLOSED_RAIL_WIDTH);
      translateX.set(0);
      setOpen(false);
      return;
    }

    const closingWidth = drawerWidth.get();
    drawerWidth.set(
      withSpring(CLOSED_RAIL_WIDTH, { duration: 300, dampingRatio: 0.8 }, (finished) => {
        if (finished) scheduleOnRN(finishClose);
      }),
    );
    translateX.set(withSpring(closingWidth, { duration: 300, dampingRatio: 0.8 }));
  };

  const {
    messages,
    sessions,
    isStreaming,
    isLoadingHistory,
    historyError,
    activeToolName,
    pendingConfirmation,
    error,
    available,
    unavailableReason,
    sendMessage,
    abort,
    resetConversation,
    refreshHistory,
    loadSession,
    resolveConfirmation,
  } = useAssistantChat(userId);

  const handleSend = async () => {
    if (!draft.trim() || isStreaming || !available) return;
    const text = draft;
    if (await sendMessage(text)) setDraft('');
  };

  const handleNewChat = () => {
    resetConversation();
    setShowHistory(false);
  };

  const toggleHistory = () => {
    const shouldShow = !showHistory;
    setShowHistory(shouldShow);
    if (shouldShow) void refreshHistory();
  };

  if (!open) {
    return (
      <YStack
        width={inFlow ? CLOSED_RAIL_WIDTH : undefined}
        height={inFlow ? '100%' : undefined}
        flexShrink={0}
        position={inFlow ? 'relative' : 'absolute'}
        right={inFlow ? undefined : 0}
        top={inFlow ? undefined : '50%'}
        marginTop={inFlow ? undefined : -28}
        zIndex={1000}
        alignItems="center"
        justifyContent="center"
      >
        <Button
          onPress={openAssistant}
          accessibilityLabel={t('assistant.openLabel')}
          width={56}
          height={56}
          paddingHorizontal={0}
          backgroundColor={appTheme.color.accent}
          borderColor={appTheme.color.surface}
          borderWidth={2}
          borderRadius={16}
          hoverStyle={{
            backgroundColor: appTheme.color.accent,
            borderColor: appTheme.color.surface,
            opacity: 1,
          }}
          pressStyle={{ backgroundColor: appTheme.color.accentPressed }}
          style={{ boxShadow: '0 4px 12px rgba(15, 23, 42, 0.28)' }}
        >
          <Ionicons name="chatbubble-ellipses" size={26} color={appTheme.color.onAccent} />
        </Button>
      </YStack>
    );
  }

  return (
    <Animated.View style={[inFlow ? styles.inFlowPanel : styles.overlayPanel, panelStyle]}>
      <YStack flex={1} minWidth={0} position="relative">
        <GestureDetector gesture={resizeGesture}>
          <YStack
            position="absolute"
            left={0}
            top={0}
            bottom={0}
            width={12}
            zIndex={2}
            alignItems="center"
            justifyContent="center"
            cursor="col-resize"
            accessibilityRole="adjustable"
            accessibilityLabel={t('assistant.title')}
          >
            <YStack
              width={4}
              height={36}
              borderRadius={4}
              backgroundColor={appTheme.color.border}
            />
          </YStack>
        </GestureDetector>
        <YStack
          flex={1}
          marginLeft={12}
          direction={isRtl ? 'rtl' : 'ltr'}
          backgroundColor={appTheme.color.surface}
          borderColor={appTheme.color.border}
          borderWidth={1}
          borderRadius={appTheme.radius.card}
          overflow="hidden"
          style={{
            boxShadow: inFlow ? 'none' : '0 12px 32px rgba(15, 23, 42, 0.16)',
          }}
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
              <Button
                variant="outlined"
                size="$2"
                onPress={handleNewChat}
                disabled={isStreaming || isLoadingHistory}
                accessibilityLabel={t('assistant.newChat')}
                icon={<Ionicons name="add" size={18} color={appTheme.color.ink} />}
              />
              <Button
                variant="outlined"
                size="$2"
                onPress={toggleHistory}
                disabled={isStreaming || isLoadingHistory}
                accessibilityLabel={t('assistant.history')}
                icon={
                  <MaterialCommunityIcons name="history" size={18} color={appTheme.color.ink} />
                }
              />
              <Button
                variant="outlined"
                size="$2"
                onPress={closeAssistant}
                accessibilityLabel={t('assistant.closeLabel')}
                icon={
                  <MaterialCommunityIcons
                    name="arrow-collapse-right"
                    size={18}
                    color={appTheme.color.ink}
                  />
                }
              />
            </XStack>
          </XStack>

          <ScrollView flex={1} padding={14} contentContainerStyle={{ gap: 10 }}>
            {showHistory ? (
              <YStack gap={10}>
                <Text color={appTheme.color.heading} fontWeight="700" fontSize={15}>
                  {t('assistant.history')}
                </Text>
                {isLoadingHistory ? (
                  <XStack alignItems="center" gap={8}>
                    <Spinner size="small" color={appTheme.color.accent} />
                    <Text color={appTheme.color.muted} fontSize={13}>
                      {t('assistant.loadingHistory')}
                    </Text>
                  </XStack>
                ) : historyError ? (
                  <YStack gap={8}>
                    <Text color="#b91c1c" fontSize={13}>
                      {historyError}
                    </Text>
                    <Button variant="outlined" size="$2" onPress={() => void refreshHistory()}>
                      {t('assistant.retryHistory')}
                    </Button>
                  </YStack>
                ) : sessions.length === 0 ? (
                  <Text color={appTheme.color.muted} fontSize={13}>
                    {t('assistant.emptyHistory')}
                  </Text>
                ) : (
                  sessions.map((session) => (
                    <Button
                      key={session.id}
                      variant="outlined"
                      width="100%"
                      disabled={isLoadingHistory}
                      onPress={async () => {
                        if (await loadSession(session.id)) setShowHistory(false);
                      }}
                    >
                      <YStack alignItems="flex-start" width="100%" gap={3}>
                        <Text color={appTheme.color.heading} fontWeight="600" fontSize={14}>
                          {session.title}
                        </Text>
                        <Text color={appTheme.color.muted} fontSize={12}>
                          {new Intl.DateTimeFormat(i18n.language, {
                            dateStyle: 'short',
                            timeStyle: 'short',
                            timeZone: 'Asia/Jerusalem',
                          }).format(session.updatedAt)}
                        </Text>
                      </YStack>
                    </Button>
                  ))
                )}
              </YStack>
            ) : (
              <>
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
                      <Button
                        variant="outlined"
                        size="$2"
                        onPress={() => resolveConfirmation(false)}
                      >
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
              </>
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
      </YStack>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  inFlowPanel: {
    height: '100%',
    flexShrink: 0,
    overflow: 'hidden',
  },
  overlayPanel: {
    position: 'absolute',
    top: 8,
    bottom: 8,
    right: 0,
    zIndex: 1000,
    maxWidth: '92%',
    overflow: 'hidden',
  },
});
