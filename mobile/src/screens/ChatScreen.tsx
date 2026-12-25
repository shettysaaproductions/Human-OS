import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import {
  View, Text, TextInput, FlatList, StyleSheet,
  KeyboardAvoidingView, Platform, TouchableOpacity, ActivityIndicator,
  Pressable, ScrollView, TouchableWithoutFeedback, Animated, Dimensions, Image, Alert, Modal,
  Keyboard
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useIsFocused } from '@react-navigation/native';
import { useChatStore, Message, isFallbackMessage } from '../store/useChatStore';
import { api } from '../services/api';
import { chatService } from '../services/chatService';
import { notificationService, setChatScreenActive } from '../services/notificationService';
import { presenceService } from '../services/presenceService';
import * as Notifications from 'expo-notifications';
import { ThoughtBubble } from '../components/ThoughtBubble';
import { LiveThinkingIndicator } from '../components/LiveThinkingIndicator';
import { useTheme } from '../theme/ThemeContext';
import { OfflineBanner } from '../components/EmptyState';
import NetInfo from '@react-native-community/netinfo';
import Markdown from 'react-native-markdown-display';
import * as Clipboard from 'expo-clipboard';
import { ScrollView as GHScrollView, Swipeable } from 'react-native-gesture-handler';
import * as ImagePicker from 'expo-image-picker';
import { VoiceMode } from '../components/VoiceMode';
import {
  useAudioRecorder,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  createAudioPlayer,
  setAudioModeAsync,
} from 'expo-audio';
import {
  writeAsStringAsync,
  readAsStringAsync,
  getInfoAsync,
  cacheDirectory,
  EncodingType,
} from 'expo-file-system/legacy';

// Utility functions for WhatsApp-style formatting
const formatTime = (dateString?: string) => {
  const date = dateString ? new Date(dateString) : new Date();
  if (isNaN(date.getTime())) return '';
  let hours = date.getHours();
  const minutes = date.getMinutes();
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  hours = hours ? hours : 12; // the hour '0' should be '12'
  const minutesStr = minutes < 10 ? '0' + minutes : minutes;
  return `${hours}:${minutesStr} ${ampm}`;
};

const formatDateSeparator = (dateString?: string) => {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return '';
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (date.toDateString() === today.toDateString()) {
    return 'TODAY';
  } else if (date.toDateString() === yesterday.toDateString()) {
    return 'YESTERDAY';
  } else {
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const day = date.getDate();
    const month = months[date.getMonth()];
    const year = date.getFullYear();
    return `${day} ${month} ${year}`;
  }
};

// Silent telemetry helper
async function trackEvent(event_type: string, event_data?: object) {
  try {
    await api.post('/telemetry', { event_type, event_data, platform: Platform.OS, app_version: '0.2.5-beta' });
  } catch {}
}

// Helper to clean up raw markdown tokens for quoted reply previews
const cleanPreviewText = (text?: string): string => {
  if (!text) return '';
  return text
    .replace(/^#+\s+/gm, '') // strip markdown headings
    .replace(/^[\s]*[-*•]\s+/gm, '') // strip bullet markers
    .replace(/```[\s\S]*?```/g, '[Code]') // shorten code blocks
    .replace(/`([^`]+)`/g, '$1') // inline code
    .replace(/\*\*([^*]+)\*\*/g, '$1') // bold
    .replace(/\*([^*]+)\*/g, '$1') // italic
    .replace(/\s+/g, ' ') // collapse multi-lines
    .trim();
};

// Custom text rule to robustly handle bold text even if linebreaks break the parser, 
// or if AI forgets to close the bold tags in narrow table cells.
const customTextRule = (node: any, children: any, parent: any, styles: any) => {
  let content = node.content;
  if (!content) return <Text key={node.key} style={styles.text}>{content}</Text>;
  
  content = content.replace(/\\\*\\\*/g, '**');
  
  if (content.includes('**')) {
    const parts = content.split('**');
    return (
      <Text key={node.key} style={styles.text}>
        {parts.map((part: string, index: number) => {
          if (part.length === 0) return null;
          const isBold = index % 2 !== 0; 
          if (isBold) {
            return (
              <Text key={index} style={{ fontWeight: 'bold', color: styles.body?.color || '#000' }}>
                {part}
              </Text>
            );
          }
          return <Text key={index}>{part}</Text>;
        })}
      </Text>
    );
  }
  return <Text key={node.key} style={styles.text}>{content}</Text>;
};

// ─── Custom Markdown Table Parser ───────────────────────────────────────────
// Splits raw markdown into segments: either plain text or detected table blocks.
// This avoids relying on react-native-markdown-display's buggy table renderer.
type Segment = { type: 'markdown'; content: string } | { type: 'table'; headers: string[]; rows: string[][] };

function parseMarkdownWithTables(raw: string): Segment[] {
  const lines = raw.split('\n');
  const segments: Segment[] = [];
  let i = 0;
  let mdBuffer: string[] = [];

  const flushMd = () => {
    if (mdBuffer.length > 0) {
      segments.push({ type: 'markdown', content: mdBuffer.join('\n') });
      mdBuffer = [];
    }
  };

  while (i < lines.length) {
    const line = lines[i];
    // A table line is one that starts and ends with a pipe (after trim)
    const isTableLine = (l: string) => l.trim().startsWith('|') && l.trim().endsWith('|');
    const isSeparatorLine = (l: string) => /^\|[\s|:-]+\|$/.test(l.trim());

    if (isTableLine(line) && i + 1 < lines.length && isSeparatorLine(lines[i + 1])) {
      flushMd();
      // Parse header
      const headerCells = line.trim().slice(1, -1).split('|').map(c => c.trim());
      const tableRows: string[][] = [];
      i += 2; // skip header and separator
      while (i < lines.length && isTableLine(lines[i])) {
        const rowCells = lines[i].trim().slice(1, -1).split('|').map(c => c.trim());
        tableRows.push(rowCells);
        i++;
      }
      segments.push({ type: 'table', headers: headerCells, rows: tableRows });
    } else {
      mdBuffer.push(line);
      i++;
    }
  }
  flushMd();
  return segments;
}

// Renders a single cell's text content, handling **bold** markers
function CellText({ text, style }: { text: string; style: any }) {
  if (!text.includes('**')) {
    return <Text style={style}>{text}</Text>;
  }
  const parts = text.split('**');
  return (
    <Text style={style}>
      {parts.map((part, idx) =>
        idx % 2 !== 0
          ? <Text key={idx} style={[style, { fontWeight: 'bold' }]}>{part}</Text>
          : <Text key={idx}>{part}</Text>
      )}
    </Text>
  );
}

// Converts table data to plain text (tab-separated) for clipboard
function tableToPlainText(headers: string[], rows: string[][]): string {
  const headerLine = headers.join('\t');
  const rowLines = rows.map(row => row.join('\t'));
  return [headerLine, ...rowLines].join('\n');
}

// The beautiful custom table component — ChatGPT style with horizontal scroll + copy button
function CustomTable({ headers, rows, colors }: { headers: string[]; rows: string[][]; colors: any }) {
  const [copied, setCopied] = React.useState(false);
  const COL_MIN_WIDTH = 130;
  const colWidth = Math.max(COL_MIN_WIDTH, 180);
  const tableWidth = headers.length * colWidth;

  const handleCopy = async () => {
    await Clipboard.setStringAsync(tableToPlainText(headers, rows));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const scrollX = React.useRef(new Animated.Value(0)).current;
  const [widths, setWidths] = React.useState({ content: 1, view: 1 });

  const { content: cw, view: vw } = widths;
  const showScrollbar = cw > vw;
  const thumbWidth = Math.max((vw / cw) * vw, 30);
  const maxScrollX = cw - vw;
  const maxThumbX = vw - thumbWidth;
  
  const thumbTranslateX = scrollX.interpolate({
    inputRange: [0, Math.max(maxScrollX, 1)],
    outputRange: [0, Math.max(maxThumbX, 0)],
    extrapolate: 'clamp',
  });

  return (
    <View style={{ marginVertical: 10 }}>
      {/* Copy button row above the table */}
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginBottom: 4, paddingRight: 2 }}>
        <TouchableOpacity
          onPress={handleCopy}
          activeOpacity={0.7}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 10,
            paddingVertical: 4,
            backgroundColor: copied ? 'rgba(34,197,94,0.15)' : 'rgba(139,92,246,0.12)',
            borderRadius: 6,
            borderWidth: 1,
            borderColor: copied ? 'rgba(34,197,94,0.4)' : 'rgba(139,92,246,0.3)',
          }}
        >
          <Text style={{ fontSize: 11, marginRight: 4 }}>{copied ? '✅' : '📋'}</Text>
          <Text style={{
            fontSize: 11,
            fontWeight: '700',
            color: copied ? '#22C55E' : '#8B5CF6',
          }}>
            {copied ? 'Copied!' : 'Copy table'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Horizontally scrollable table — nestedScrollEnabled fixes FlatList conflict */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        bounces={false}
        nestedScrollEnabled={true}
        directionalLockEnabled={false}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ flexDirection: 'column' }}

        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: false })}
        onContentSizeChange={(w) => setWidths(prev => ({ ...prev, content: w }))}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          setWidths(prev => ({ ...prev, view: w }));
        }}
      >
        <View style={{
          width: tableWidth,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: colors.border,
          overflow: 'hidden',
        }}>
          {/* Header Row */}
          <View style={{ flexDirection: 'row', backgroundColor: 'rgba(139,92,246,0.12)' }}>
            {headers.map((h, ci) => (
              <View key={ci} style={{
                width: colWidth,
                borderRightWidth: ci < headers.length - 1 ? 1 : 0,
                borderRightColor: colors.border,
                borderBottomWidth: 2,
                borderBottomColor: colors.border,
                padding: 10,
              }}>
                <CellText text={h} style={{ fontWeight: 'bold', fontSize: 14, color: colors.assistantText }} />
              </View>
            ))}
          </View>
          {/* Data Rows */}
          {rows.map((row, ri) => (
            <View key={ri} style={{
              flexDirection: 'row',
              backgroundColor: ri % 2 === 0 ? 'transparent' : 'rgba(0,0,0,0.03)',
            }}>
              {headers.map((_, ci) => (
                <View key={ci} style={{
                  width: colWidth,
                  borderRightWidth: ci < headers.length - 1 ? 1 : 0,
                  borderRightColor: colors.border,
                  borderBottomWidth: ri < rows.length - 1 ? 1 : 0,
                  borderBottomColor: colors.border,
                  padding: 10,
                }}>
                  <CellText text={row[ci] ?? ''} style={{ fontSize: 14, color: colors.assistantText, lineHeight: 20 }} />
                </View>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>

      {/* Custom Table Scrollbar */}
      {showScrollbar && (
        <View style={{ height: 6, width: '100%', backgroundColor: colors.background === '#1A1A1A' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)', borderRadius: 3, marginTop: 8 }}>
          <Animated.View style={{
            height: '100%',
            width: thumbWidth,
            backgroundColor: colors.background === '#1A1A1A' ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.3)',
            borderRadius: 3,
            transform: [{ translateX: thumbTranslateX }]
          }} />
        </View>
      )}
    </View>
  );
}

// Converts Nova's custom <NOVA_TABLE> format to standard markdown tables.
// Mirrors backend convertNovaTable exactly — runs on frontend as safety net.
function convertNovaTable(raw: string): string {
  return raw.replace(/<NOVA_TABLE>([\s\S]*?)<\/NOVA_TABLE>/gi, (_, tableContent: string) => {
    const lines = tableContent.split('\n')
      .map((l: string) => l.trim())
      .filter((l: string) => l.length > 0);
    if (lines.length < 2) return tableContent;
    const headers = lines[0].split('|').map((h: string) => h.trim()).filter(Boolean);
    const separator = headers.map(() => '---');
    const mdLines = [
      '| ' + headers.join(' | ') + ' |',
      '| ' + separator.join(' | ') + ' |',
      ...lines.slice(1).map((line: string) => {
        const cells = line.split('|').map((c: string) => c.trim());
        while (cells.length < headers.length) cells.push('');
        return '| ' + cells.slice(0, headers.length).join(' | ') + ' |';
      })
    ];
    return mdLines.join('\n');
  });
}

// Cleans a single table cell — mirrors backend sanitizeTableCell exactly.
// Also converts Wikipedia Yes/No icon images to actual 'Yes' / 'No' text.
function sanitizeTableCell(cell: string): string {
  let c = cell;
  // Step 0: Convert known Yes/No icon image URLs to plain text BEFORE stripping.
  // The AI uses Wikipedia checkmark/X icons — we decode them to readable text.
  c = c.replace(/!?\s*\[[^\]]*\]\(https?:\/\/[^)]*(?:green|yes|check|tick|correct)[^)]*\)/gi, 'Yes');
  c = c.replace(/!?\s*\[[^\]]*\]\(https?:\/\/[^)]*(?:red|nope|\bno\b|x_icon|wrong|false|cross)[^)]*\)/gi, 'No');
  c = c.replace(/!?\s*\[[^\]]*\]\(https?:\/\/[^)]*(?:question|unknown|maybe|partial)[^)]*\)/gi, 'Partial');
  // Step 1. Remove remaining markdown images/links
  c = c.replace(/!?\s*\[[^\]]*\]\([^)]*\)/g, '');
  // Step 2. Remove bare URLs
  c = c.replace(/https?:\/\/\S+/g, '');
  // Step 3. Remove HTML tags including UNCLOSED (e.g. <img src=" has no closing >)
  c = c.replace(/<[a-zA-Z/][^>]*/g, '');
  c = c.replace(/>/g, ''); // stray closing >
  // Step 4. Remove all backslashes
  c = c.replace(/\\/g, '');
  // Step 5. Remove lone !
  c = c.replace(/!/g, '');
  // Step 6. Remove empty brackets and parens
  c = c.replace(/\[\s*\]/g, '').replace(/\(\s*\)/g, '');
  // Step 7. Normalize whitespace
  return c.replace(/\s+/g, ' ').trim();
}


// Client-side last-resort sanitizer — cell-by-cell approach, immune to unclosed HTML.
function sanitizeContent(raw: string): string {
  // Step 0: Convert <NOVA_TABLE> format to standard markdown (frontend safety net)
  const converted = convertNovaTable(raw);
  return converted
    .split('\n')
    .map(line => {
      const trimmed = line.trim();
      if (trimmed.startsWith('|')) {
        const parts = line.split('|');
        const sanitizedParts = parts.map(cell => sanitizeTableCell(cell));
        return '| ' + sanitizedParts.filter((_, i) => i > 0 && i < parts.length - 1).join(' | ') + ' |';
      }
      return line
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[a-zA-Z\/][^>]*>/g, '') // catches valid HTML tags safely without stripping bare '>'
        .replace(/<[a-zA-Z\/][^>]*$/g, '') // catches trailing unclosed HTML tags
        .replace(/\\\|/g, '|');
    })
    .join('\n');
}



// Top-level SmartMarkdown component that splits content into table/non-table segments
function SmartMarkdown({ content, mdStyle, mdRules, colors, onLongPress, onPress }: { content: string; mdStyle: any; mdRules: any; colors: any; onLongPress?: () => void; onPress?: () => void }) {
  const segments = useMemo(() => parseMarkdownWithTables(sanitizeContent(content)), [content]);
  return (
    <View>
      {segments.map((seg, idx) => {
        if (seg.type === 'table') {
          return <CustomTable key={idx} headers={seg.headers} rows={seg.rows} colors={colors} />;
        }
        if (seg.content.trim() === '') return null;
        return (
          <Pressable key={idx} onLongPress={onLongPress} onPress={onPress} delayLongPress={150}>
            <Markdown style={mdStyle} rules={mdRules}>
              {seg.content}
            </Markdown>
          </Pressable>
        );
      })}
    </View>
  );
}

// ── Branded Nova Loader — shown on cold start before cache hydrates ───────────
function NovaLoader() {
  const pulse = React.useRef(new Animated.Value(1)).current;
  React.useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.15, duration: 800, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 800, useNativeDriver: true }),
      ])
    ).start();
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: '#0D0D0D', alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{
        width: 72, height: 72, borderRadius: 36,
        backgroundColor: '#8B5CF6',
        alignItems: 'center', justifyContent: 'center',
        transform: [{ scale: pulse }],
        shadowColor: '#8B5CF6', shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.8, shadowRadius: 24, elevation: 20,
      }}>
        <Text style={{ color: '#fff', fontSize: 32, fontWeight: 'bold' }}>N</Text>
      </Animated.View>
      <Text style={{ color: 'rgba(255,255,255,0.5)', marginTop: 24, fontSize: 14, letterSpacing: 1 }}>
        Connecting to Nova...
      </Text>
    </View>
  );
}

// ── Lifestyle Tracks for Autonomous Smart Living Companion ────────────────────
interface LifestylePrompt {
  id: string;
  category: string;
  emoji: string;
  title: string;
  description: string;
  prompt: string;
  badge: string;
  color: string;
}

const LIFESTYLE_TRACKS: LifestylePrompt[] = [
  {
    id: 'fitness',
    category: 'Fitness',
    emoji: '🏋️',
    title: 'Fitness & Health',
    description: 'Log workout, meals & health routine',
    prompt: "Let's log my workout and diet today. Keep me accountable on my fitness goals!",
    badge: 'Fitness',
    color: '#10B981',
  },
  {
    id: 'student',
    category: 'Student',
    emoji: '🎓',
    title: 'Student & Learning',
    description: 'Exam prep, study routines & concepts',
    prompt: "Help me create an exam study schedule for this week with deep work blocks.",
    badge: 'Learning',
    color: '#3B82F6',
  },
  {
    id: 'work',
    category: 'Work',
    emoji: '💼',
    title: 'Work & Productivity',
    description: 'Daily standup, priorities & sprint focus',
    prompt: "Plan my top 3 high-impact focus blocks and action items for today.",
    badge: 'Career',
    color: '#8B5CF6',
  },
  {
    id: 'pet',
    category: 'Pet Parent',
    emoji: '🐾',
    title: 'Pet Parent',
    description: 'Feeding times, walks & vet tracking',
    prompt: "Help me track my pet's feeding routine, walking times, and vet checkups.",
    badge: 'Pet Care',
    color: '#F59E0B',
  },
  {
    id: 'creative',
    category: 'Creative',
    emoji: '🎨',
    title: 'Creative & Ideas',
    description: 'Brainstorming, drafting & new angles',
    prompt: "Brainstorm 5 innovative concepts and fresh angles for my new creative project.",
    badge: 'Creative',
    color: '#EC4899',
  },
  {
    id: 'habits',
    category: 'Habits',
    emoji: '🧘',
    title: 'Habits & Routine',
    description: 'Morning rituals & evening reflection',
    prompt: "Set up a high-energy morning routine and a quick evening reflection for my habits.",
    badge: 'Mindset',
    color: '#6366F1',
  },
  {
    id: 'founder',
    category: 'Founder',
    emoji: '🚀',
    title: 'Founder & Venture',
    description: 'Venture ops, cash flow, team & customer execution',
    prompt: "Let's review my business priorities, venture tasks, and critical cash flow milestones today.",
    badge: 'Founder',
    color: '#EC4899',
  },
  {
    id: 'parenting',
    category: 'Parenting',
    emoji: '👶',
    title: 'Family & Parenting',
    description: 'Baby milestones, feeding, vaccines & family sync',
    prompt: "Help me log and track my child's milestone schedule, feeding times, and family calendar.",
    badge: 'Family',
    color: '#F43F5E',
  },
  {
    id: 'finance_track',
    category: 'Finance',
    emoji: '💰',
    title: 'Finance & Wealth',
    description: 'Expense logging, savings targets & budgets',
    prompt: "Help me log today's expenses and review progress against my monthly budget.",
    badge: 'Finance',
    color: '#10B981',
  },
  {
    id: 'wellness',
    category: 'Wellness',
    emoji: '🕊️',
    title: 'Mental Clarity & Calm',
    description: 'De-stress, emotional grounding & breathwork',
    prompt: "I need a quick 5-minute mental reset. Help me de-stress, reflect, and regain focus.",
    badge: 'Calm',
    color: '#06B6D4',
  },
];

const QUICK_ACTION_CHIPS = [
  { id: 'lifestyle_hub', icon: '🌟', label: 'Lifestyles', isModal: true },
  { id: 'remind', icon: '⏰', label: 'Remind', prefix: 'Remind me to ' },
  { id: 'goal', icon: '🎯', label: 'Goal', prefix: 'My goal is: ' },
  { id: 'workout', icon: '💪', label: 'Workout', prefix: 'Log workout / nutrition: ' },
  { id: 'study', icon: '📚', label: 'Study', prefix: 'Explain simply & quiz me on: ' },
  { id: 'work', icon: '💼', label: 'Work', prefix: 'Action items & plan for: ' },
  { id: 'habit', icon: '🧘', label: 'Habit', prefix: 'Track habit / streak: ' },
  { id: 'finance', icon: '💰', label: 'Finance', prefix: 'Log expense / budget: ' },
  { id: 'pet', icon: '🐾', label: 'Pet Care', prefix: 'Log pet routine / symptom: ' },
  { id: 'creative', icon: '✨', label: 'Idea', prefix: 'Brainstorm 5 creative ideas for: ' },
  { id: 'routine', icon: '🌿', label: 'Routine', prefix: 'My routine today is: ' },
  { id: 'note', icon: '📝', label: 'Note', prefix: 'Note: ' },
  { id: 'brain', icon: '🧠', label: 'Brain Galaxy', isNavigation: true },
];

export const ALL_QUICK_PREFIXES = QUICK_ACTION_CHIPS.map(c => c.prefix).filter(Boolean) as string[];

function LifestyleOnboardingHub({
  colors,
  onSelectPrompt,
  onCustomize,
  isInModal = false,
}: {
  colors: any;
  onSelectPrompt: (text: string) => void;
  onCustomize: (text: string) => void;
  isInModal?: boolean;
}) {
  const [selectedCategory, setSelectedCategory] = useState('All');
  const categories = ['All', 'Founder', 'Work', 'Student', 'Parenting', 'Fitness', 'Finance', 'Habits', 'Pet Parent', 'Creative', 'Wellness'];

  const filtered = selectedCategory === 'All'
    ? LIFESTYLE_TRACKS
    : LIFESTYLE_TRACKS.filter(t => t.category === selectedCategory);

  return (
    <View style={s.lifestyleHubContainer}>
      {/* Hero Avatar & Mindset */}
      <View style={s.lifestyleHero}>
        <View style={s.lifestyleAvatarOrb}>
          <Text style={s.lifestyleAvatarText}>N</Text>
        </View>
        <Text style={[s.lifestyleTitle, { color: colors.textPrimary }]}>Meet Nova</Text>
        <Text style={[s.lifestyleSubtitle, { color: colors.textSecondary }]}>
          Your autonomous living companion • Connected to memory & cognitive mind
        </Text>
        <View style={s.lifestyleStatusPill}>
          <View style={s.onlineDotPulse} />
          <Text style={s.lifestyleStatusText}>Ready to empower your lifestyle</Text>
        </View>
      </View>

      {/* Category Pills */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        nestedScrollEnabled={true}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.categoryScrollContent}
        style={s.categoryScroll}
      >
        {categories.map(cat => {
          const isActive = selectedCategory === cat;
          return (
            <TouchableOpacity
              key={cat}
              style={[
                s.catPill,
                { borderColor: isActive ? '#8B5CF6' : colors.border },
                isActive && { backgroundColor: 'rgba(139, 92, 246, 0.2)' }
              ]}
              onPress={() => setSelectedCategory(cat)}
            >
              <Text
                style={[
                  s.catPillText,
                  { color: isActive ? '#A78BFA' : colors.textSecondary }
                ]}
              >
                {cat}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Lifestyle Cards */}
      <View style={s.tracksGrid}>
        {filtered.map(track => (
          <View
            key={track.id}
            style={[
              s.trackCard,
              { backgroundColor: 'rgba(255, 255, 255, 0.03)', borderColor: colors.border }
            ]}
          >
            <View style={s.trackCardHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ fontSize: 20 }}>{track.emoji}</Text>
                <Text style={[s.trackTitle, { color: colors.textPrimary }]}>{track.title}</Text>
              </View>
              <View style={[s.trackBadge, { backgroundColor: `${track.color}20`, borderColor: `${track.color}40` }]}>
                <Text style={[s.trackBadgeText, { color: track.color }]}>{track.badge}</Text>
              </View>
            </View>

            <Text style={[s.trackDesc, { color: colors.textSecondary }]}>
              {track.description}
            </Text>

            <View style={s.promptBox}>
              <Text style={s.promptPreview} numberOfLines={2}>
                "{track.prompt}"
              </Text>
            </View>

            <View style={s.trackActionsRow}>
              <TouchableOpacity
                style={[s.trackActionBtn, { backgroundColor: '#8B5CF6' }]}
                onPress={() => onSelectPrompt(track.prompt)}
                activeOpacity={0.7}
              >
                <Text style={s.trackActionBtnText}>Send Now ↑</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.trackCustomizeBtn, { borderColor: colors.border }]}
                onPress={() => onCustomize(track.prompt)}
                activeOpacity={0.7}
              >
                <Text style={[s.trackCustomizeBtnText, { color: colors.textSecondary }]}>Edit ✏️</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function SwipeableBubble({ item, children, onReply }: { item: Message, children: React.ReactNode, onReply: (msg: Message) => void }) {
  const swipeRef = useRef<any>(null);
  return (
    <Swipeable
      ref={swipeRef}
      renderLeftActions={() => (
        <View style={{ justifyContent: 'center', paddingLeft: 16, width: 60 }}>
          <Text style={{ fontSize: 24, transform: [{ scaleX: -1 }] }}>↩️</Text>
        </View>
      )}
      onSwipeableOpen={() => {
        onReply(item);
        setTimeout(() => swipeRef.current?.close(), 50);
      }}
      overshootLeft={false}
      friction={2}
    >
      {children}
    </Swipeable>
  );
}

export function ChatScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => setIsKeyboardVisible(true)
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setIsKeyboardVisible(false)
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);
  const { messages, isTyping, isHydrated, hydrateMessages, sendMessage, abortGeneration, retryMessage, diagnostics, developerMode, loadOlderMessages, isLoadingMore, hasMoreMessages, checkProactiveMessages, replyingTo, setReplyingTo, updateMessageReaction, switchMessageVersion, regenerateBranch } = useChatStore();
  const reversedMessages = useMemo(() => [...messages].reverse(), [messages]);
  const [inputText, setInputText] = useState('');
  const [selectedMessageIds, setSelectedMessageIds] = useState<string[]>([]);
  const [versionModalMessage, setVersionModalMessage] = useState<Message | null>(null);
  const [fullScreenImageUri, setFullScreenImageUri] = useState<string | null>(null);
  const [isSearchActive, setIsSearchActive] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [copyToastText, setCopyToastText] = useState<string | null>(null);
  const [newMessagesWhileScrolled, setNewMessagesWhileScrolled] = useState(0);
  const lastSendTimestampRef = useRef(0);
  const flatListRef = useRef<FlatList>(null);
  const inputRef = useRef<TextInput>(null);
  const [mainWidths, setMainWidths] = React.useState({ content: 1, view: 1 });
  const mainScrollY = React.useRef(new Animated.Value(0)).current;
  const [selectedImage, setSelectedImage] = useState<{ uri: string, base64: string } | null>(null);
  const inputTextRef = useRef(inputText);
  inputTextRef.current = inputText;
  const selectedImageRef = useRef(selectedImage);
  selectedImageRef.current = selectedImage;
  const isFocused = useIsFocused();
  const [isOffline, setIsOffline] = useState(false);
  const [isLifestyleModalVisible, setIsLifestyleModalVisible] = useState(false);
  const [isVoiceModeVisible, setIsVoiceModeVisible] = useState(false);
  const lastKnownNewestIdRef = useRef<string | null>(null);
  const isSelectionMode = selectedMessageIds.length > 0;

  // Audio recording and playback state for Voice Messages
  const lastRecordedUrlRef = useRef<string | null>(null);
  const isSubmittingVoiceRef = useRef<boolean>(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY, (status) => {
    if (status?.url) {
      lastRecordedUrlRef.current = status.url;
    }
  });
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activePlayerRef = useRef<any>(null);
  const [activePlayingId, setActivePlayingId] = useState<string | null>(null);
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);
  const [isEarpieceMode, setIsEarpieceMode] = useState(false);
  const [isShieldHudVisible, setIsShieldHudVisible] = useState(true);
  const shieldHudTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const resetShieldHudTimer = useCallback(() => {
    setIsShieldHudVisible(true);
    if (shieldHudTimerRef.current) clearTimeout(shieldHudTimerRef.current);
    shieldHudTimerRef.current = setTimeout(() => {
      setIsShieldHudVisible(false);
    }, 3500);
  }, []);

  const toggleEarpieceMode = useCallback((forceVal?: boolean) => {
    setIsEarpieceMode(prev => {
      const next = forceVal !== undefined ? forceVal : !prev;
      setAudioModeAsync({
        playsInSilentMode: true,
        interruptionMode: 'doNotMix',
        shouldRouteThroughEarpiece: next,
      }).catch(err => console.warn('[AudioMode] setAudioModeAsync earpiece toggle failed:', err));
      if (next) {
        resetShieldHudTimer();
      }
      return next;
    });
  }, [resetShieldHudTimer]);

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      if (shieldHudTimerRef.current) clearTimeout(shieldHudTimerRef.current);
      if (activePlayerRef.current) {
        try { activePlayerRef.current.pause(); } catch {}
      }
      setAudioModeAsync({
        playsInSilentMode: true,
        interruptionMode: 'doNotMix',
        shouldRouteThroughEarpiece: false,
      }).catch(() => {});
    };
  }, []);

  const startVoiceRecording = async () => {
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) {
        Alert.alert('Microphone Permission', 'Please enable microphone access in settings to send voice messages.');
        return;
      }
      if (activePlayerRef.current) {
        try { activePlayerRef.current.pause(); } catch {}
        activePlayerRef.current = null;
        setActivePlayingId(null);
      }

      setRecordingSeconds(0);
      lastRecordedUrlRef.current = null;
      // Android AudioRecorder requires prepareToRecordAsync() before record(), otherwise record() is ignored
      await recorder.prepareToRecordAsync();
      recorder.record();
      setIsRecording(true);

      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err: any) {
      console.warn('[VoiceMessage] Failed to start recording', err);
      Alert.alert('Recording Error', `Could not access the microphone: ${err?.message || 'Please try again.'}`);
    }
  };

  const cancelVoiceRecording = async () => {
    try {
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      setIsRecording(false);
      setRecordingSeconds(0);
      lastRecordedUrlRef.current = null;
      try {
        await recorder.stop();
      } catch {}
    } catch (err) {
      console.warn('[VoiceMessage] Cancel recording error', err);
    }
  };

  const stopAndSendVoiceRecording = async () => {
    if (isSubmittingVoiceRef.current) return;
    isSubmittingVoiceRef.current = true;

    try {
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      const duration = recordingSeconds || 1;
      setIsRecording(false);
      setRecordingSeconds(0);

      await recorder.stop();
      const status = recorder.getStatus();
      const recordedUri = (recorder as any).uri || status?.url || lastRecordedUrlRef.current;
      if (!recordedUri) {
        console.warn('[VoiceMessage] No recorded audio URI found');
        Alert.alert('Recording Error', 'Could not locate the recorded audio file. Please try speaking again.');
        return;
      }

      // Check physical file existence and minimum size (> 100 bytes)
      const fileInfo = await getInfoAsync(recordedUri);
      if (!fileInfo.exists || (fileInfo as any).size < 100) {
        console.warn('[VoiceMessage] Audio file does not exist or is too small', recordedUri, fileInfo);
        Alert.alert('Recording Empty', 'The recording was too short or empty. Please record for at least 1-2 seconds.');
        return;
      }

      const base64Audio = await readAsStringAsync(recordedUri, {
        encoding: EncodingType.Base64,
      });

      if (!base64Audio || base64Audio.length < 50) {
        console.warn('[VoiceMessage] Empty or corrupt base64 audio read from recording');
        Alert.alert('Recording Error', 'Could not read audio data from recording. Please try again.');
        return;
      }

      console.log(`[VoiceMessage] Successfully recorded ${duration}s voice message (${base64Audio.length} b64 chars). Sending...`);
      sendMessage('', undefined, undefined, base64Audio, recordedUri, duration, true);
    } catch (err: any) {
      console.warn('[VoiceMessage] Failed to stop and send recording', err);
      Alert.alert('Voice Message Error', `Failed to send voice message: ${err?.message || 'Please try again.'}`);
    } finally {
      isSubmittingVoiceRef.current = false;
    }
  };

  const handleTogglePlayAudio = async (messageId: string, audioSource?: string) => {
    if (activePlayingId === messageId) {
      if (activePlayerRef.current) {
        try { activePlayerRef.current.pause(); } catch {}
        activePlayerRef.current = null;
      }
      setActivePlayingId(null);
      setIsEarpieceMode(false);
      setAudioModeAsync({
        playsInSilentMode: true,
        interruptionMode: 'doNotMix',
        shouldRouteThroughEarpiece: false,
      }).catch(() => {});
      return;
    }

    if (activePlayerRef.current) {
      try { activePlayerRef.current.pause(); } catch {}
      activePlayerRef.current = null;
      setActivePlayingId(null);
      setIsEarpieceMode(false);
      setAudioModeAsync({
        playsInSilentMode: true,
        interruptionMode: 'doNotMix',
        shouldRouteThroughEarpiece: false,
      }).catch(() => {});
    }

    try {
      let fileUri = audioSource;

      // 1. Verify existing file URI on disk
      if (fileUri && fileUri.startsWith('file://')) {
        const info = await getInfoAsync(fileUri).catch(() => null);
        if (!info?.exists) {
          fileUri = undefined;
        }
      }

      // 2. If no valid file URI but base64 is available, write to disk
      if (!fileUri && audioSource && !audioSource.startsWith('file://') && !audioSource.startsWith('http')) {
        const rawB64 = audioSource.replace(/^data:audio\/\w+;base64,/, '');
        const tempPath = `${cacheDirectory}voice_${messageId.replace(/[^a-zA-Z0-9]/g, '_')}.wav`;
        await writeAsStringAsync(tempPath, rawB64, { encoding: EncodingType.Base64 });
        fileUri = tempPath;
        useChatStore.getState().setAudioUri(messageId, tempPath);
      }

      // 3. Fallback: On-demand download from backend if audio is missing locally (WhatsApp-style)
      if (!fileUri) {
        setLoadingAudioId(messageId);
        const remoteAudio = await chatService.getMessageAudio(messageId);
        setLoadingAudioId(null);
        if (remoteAudio?.audio_base64) {
          const rawB64 = remoteAudio.audio_base64.replace(/^data:audio\/\w+;base64,/, '');
          const tempPath = `${cacheDirectory}voice_${messageId.replace(/[^a-zA-Z0-9]/g, '_')}.wav`;
          await writeAsStringAsync(tempPath, rawB64, { encoding: EncodingType.Base64 });
          fileUri = tempPath;
          useChatStore.getState().setAudioUri(messageId, tempPath);
        }
      }

      if (!fileUri) {
        console.warn('[VoicePlayback] No audio source available for message', messageId);
        return;
      }

      const player = createAudioPlayer({ uri: fileUri });
      activePlayerRef.current = player;
      setActivePlayingId(messageId);

      player.addListener?.('playbackStatusUpdate', (status: any) => {
        if (status?.didJustFinish || status?.isLoaded === false) {
          setActivePlayingId(null);
          activePlayerRef.current = null;
          setIsEarpieceMode(false);
          setAudioModeAsync({
            playsInSilentMode: true,
            interruptionMode: 'doNotMix',
            shouldRouteThroughEarpiece: false,
          }).catch(() => {});
        }
      });

      player.play();
    } catch (err: any) {
      console.warn('[VoicePlayback] Error playing audio', err);
      setActivePlayingId(null);
      activePlayerRef.current = null;
      setLoadingAudioId(null);
      setIsEarpieceMode(false);
      setAudioModeAsync({
        playsInSilentMode: true,
        interruptionMode: 'doNotMix',
        shouldRouteThroughEarpiece: false,
      }).catch(() => {});
    }
  };

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showCopyToast = useCallback((msg: string = 'Copied to clipboard') => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setCopyToastText(msg);
    toastTimerRef.current = setTimeout(() => {
      setCopyToastText(null);
      toastTimerRef.current = null;
    }, 2200);
  }, []);

  const assistantMdStyle = useMemo(() => ({
    body: { color: colors.assistantText, fontSize: 16, lineHeight: 22 },
    heading1: { color: colors.assistantText, fontSize: 24, fontWeight: 'bold' as const, marginVertical: 12 },
    heading2: { color: colors.assistantText, fontSize: 20, fontWeight: 'bold' as const, marginVertical: 10 },
    heading3: { color: colors.assistantText, fontSize: 18, fontWeight: 'bold' as const, marginVertical: 8 },
    strong: { fontWeight: 'bold' as const, color: colors.assistantText },
    em: { fontStyle: 'italic' as const, color: colors.assistantText },
    u: { textDecorationLine: 'underline' as const },
    blockquote: { backgroundColor: 'rgba(139, 92, 246, 0.1)', borderLeftWidth: 4, borderLeftColor: '#8B5CF6', paddingHorizontal: 12, paddingVertical: 8, marginVertical: 8, borderRadius: 4 },
    code_block: { backgroundColor: 'rgba(0,0,0,0.1)', padding: 10, borderRadius: 8, marginVertical: 8, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', color: colors.assistantText },
    hr: { backgroundColor: colors.border, height: 1, marginVertical: 12 },
    list_item: { flexShrink: 1 },
    bullet_list_content: { flexShrink: 1 },
    ordered_list_content: { flexShrink: 1 },
  }), [colors]);

  const assistantMdRules = useMemo(() => ({
    fence: (node: any, _c: any, _p: any, _s: any) => {
      const content = node.content;
      const language = node.sourceInfo;
      const isCopyable = language === 'copyable';
      return (
        <View key={node.key} style={s.fenceContainer}>
          <View style={s.fenceHeader}>
            <Text style={s.fenceLanguage}>{isCopyable ? 'Content' : (language || 'Code')}</Text>
            <TouchableOpacity
              style={s.copyButton}
              onPress={async () => {
                await Clipboard.setStringAsync(content);
                showCopyToast('Code copied to clipboard');
              }}
            >
              <Text style={s.copyButtonText}>Copy</Text>
            </TouchableOpacity>
          </View>
          <View style={s.fenceContent}>
            {isCopyable ? (
              <SmartMarkdown
                content={content}
                colors={colors}
                mdStyle={{
                  body: { color: colors.assistantText, fontSize: 16, lineHeight: 24 },
                  strong: { fontWeight: 'bold' },
                  em: { fontStyle: 'italic' },
                  heading1: { color: colors.assistantText, fontSize: 24, fontWeight: 'bold', marginVertical: 8 },
                  heading2: { color: colors.assistantText, fontSize: 20, fontWeight: 'bold', marginVertical: 8 },
                  heading3: { color: colors.assistantText, fontSize: 18, fontWeight: 'bold', marginVertical: 8 },
                  blockquote: { backgroundColor: 'rgba(139, 92, 246, 0.1)', borderLeftWidth: 4, borderLeftColor: '#8B5CF6', paddingHorizontal: 12, paddingVertical: 8, marginVertical: 8, borderRadius: 4 },
                }}
                mdRules={{ text: customTextRule }}
              />
            ) : (
              <Text style={{ color: colors.assistantText, fontSize: 14, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }}>
                {content}
              </Text>
            )}
          </View>
        </View>
      );
    },
    textgroup: (node: any, children: any, _p: any, styles: any) => (
      <Text key={node.key} style={styles.textgroup}>{children}</Text>
    ),
    text: customTextRule,
  }), [colors, showCopyToast]);

  const displayedMessages = useMemo(() => {
    const list = (!isSearchActive || !searchQuery.trim())
      ? reversedMessages
      : reversedMessages.filter(m => m.content && m.content.toLowerCase().includes(searchQuery.toLowerCase().trim()));
    const seen = new Set<string>();
    return list.filter(m => {
      if (!m.id || seen.has(m.id)) return false;
      seen.add(m.id);
      return true;
    });
  }, [reversedMessages, isSearchActive, searchQuery]);
  
  const toggleSelectMessage = useCallback((id: string) => {
    setSelectedMessageIds(prev => {
      if (prev.includes(id)) {
        return prev.filter(item => item !== id);
      } else {
        return [...prev, id];
      }
    });
  }, []);
  const didTrackOpen = useRef(false);
  const isNearBottomRef = useRef(true);
  const isInitialScrollRef = useRef(true);
  const currentOffsetRef = useRef(0);
  
  const [showScrollDown, setShowScrollDown] = useState(false);
  const showScrollDownRef = useRef(false);

  const handleScroll = useRef(
    Animated.event(
      [{ nativeEvent: { contentOffset: { y: mainScrollY } } }],
      {
        useNativeDriver: false,
        listener: (e: any) => {
          presenceService.onUserActivity();
          const y = e.nativeEvent?.contentOffset?.y ?? 0;
          currentOffsetRef.current = y;
          isNearBottomRef.current = y < 100;
          if (y < 100) {
            setNewMessagesWhileScrolled(0);
          }
          const shouldShow = y > 250;
          if (shouldShow !== showScrollDownRef.current) {
            showScrollDownRef.current = shouldShow;
            setShowScrollDown(shouldShow);
          }
        }
      }
    )
  ).current;

  const logEvent = (eventName: string, explicitOffset?: number) => {
    const offset = explicitOffset !== undefined ? explicitOffset : currentOffsetRef.current;
    console.log(`[DIAGNOSTIC] ${new Date().toISOString()} | ${eventName} | messages.length: ${messages.length} | contentOffset: ${offset}`);
  };

  useEffect(() => {
    logEvent('MESSAGES_COUNT');
    if (messages.length === 0) return;
    const newestMsg = messages[messages.length - 1];
    if (!lastKnownNewestIdRef.current) {
      lastKnownNewestIdRef.current = newestMsg.id;
      return;
    }
    if (newestMsg.id !== lastKnownNewestIdRef.current) {
      lastKnownNewestIdRef.current = newestMsg.id;
      if (!isNearBottomRef.current) {
        setNewMessagesWhileScrolled(prev => prev + 1);
      }
    }
  }, [messages]);

  useEffect(() => {
    if (isHydrated) {
      logEvent('HYDRATION_COMPLETE');
    }
  }, [isHydrated]);

  useEffect(() => {
    navigation.setOptions({
      gestureEnabled: !isSelectionMode,
    });
  }, [navigation, isSelectionMode]);

  useEffect(() => {
    presenceService.onChatOpen();
  }, []);

  useEffect(() => {
    const unsub = NetInfo.addEventListener(state => {
      setIsOffline(!(state.isConnected && state.isInternetReachable !== false));
    });
    return () => unsub();
  }, []);

  const hasRenderedList = useRef(false);
  if (!hasRenderedList.current && isHydrated) {
    hasRenderedList.current = true;
    logEvent('FLATLIST_FIRST_RENDER');
  }


  
  const [stickyDate, setStickyDate] = useState<string | null>(null);

  // Diagnostics — dev mode only
  useEffect(() => {
    if (developerMode && messages.length > 0) {
      console.log('Messages stored in Zustand:', messages.length);
      console.log('Oldest message:', messages[0]?.timestamp);
      console.log('Newest message:', messages[messages.length - 1]?.timestamp);
    }
  }, [developerMode, messages.length]);
  useEffect(() => {
    logEvent('COMPONENT_MOUNT');
    hydrateMessages();

    // Read receipt: opening the chat means Nova's pending messages are now seen.
    // Fires the seen-signal so Nova's situation brief reflects "read" (not left-on-read).
    chatService.markMessagesRead();

    // Presence heartbeat: ping online every 30s while on chat screen.
    // Fixes stale presence contradiction ("AWAY" + "ACTIVE_CHATTING" at the same time).
    chatService.updatePresence('online');
    const presenceHeartbeat = setInterval(() => {
      chatService.updatePresence('online');
    }, 30_000);

    // Suppress push notification banners while user is on chat screen (WhatsApp-style)
    setChatScreenActive(true);

    if (!didTrackOpen.current) {
      didTrackOpen.current = true;
      trackEvent('app_open');
    }

    // ── Clear notification tray when chat is opened (WhatsApp-style) ────────
    const clearNotifications = () => {
      Notifications.dismissAllNotificationsAsync().catch(() => {});
      Notifications.setBadgeCountAsync(0).catch(() => {});
    };
    clearNotifications();

    // ── Push notification → immediate message fetch ──────────────────────────
    notificationService.setOnNovaReplyCallback(() => {
      // Small delay so the DB connection can re-hydrate if the OS fully closed the app
      setTimeout(() => {
        checkProactiveMessages();
      }, 500);
    });

    // ── AppState listener: fallback refresh + queue rescue when app returns to foreground ──
    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        clearNotifications(); // Clear tray every time user comes back to chat
        checkProactiveMessages();
        // Read receipt: user came back and is viewing the chat — mark Nova's messages seen
        chatService.markMessagesRead();
        // Kick queue in case it got stuck while app was backgrounded
        useChatStore.getState().processQueue();
        // Update presence when app comes to foreground
        chatService.updatePresence('online');
      } else if (nextState === 'background') {
        chatService.updatePresence('away');
      }
    };
    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => {
      subscription.remove();
      clearInterval(presenceHeartbeat);
      chatService.updatePresence('away');
      // Restore notification banners when user leaves chat screen
      setChatScreenActive(false);
      // Clear the callback on unmount to avoid stale closures
      notificationService.setOnNovaReplyCallback(() => {});
    };
  }, []);

  // ── Focus tracking: set the banner-suppress flag from the actual screen focus.
  // Without this, pushing a stack screen (Settings/Brain/...) kept ChatScreen mounted
  // and _isChatScreenActive true, so every notification banner/sound was suppressed
  // on those screens. Now pushing a screen re-enables banners, popping back re-suppresses.
  useEffect(() => {
    setChatScreenActive(isFocused);
  }, [isFocused]);

  const handleSend = useCallback((overrideText?: string) => {
    const now = Date.now();
    if (now - lastSendTimestampRef.current < 400) {
      console.log('[CHAT] Discarding rapid duplicate send');
      return;
    }
    lastSendTimestampRef.current = now;

    const currentImage = selectedImageRef.current;
    const textToEvaluate = typeof overrideText === 'string' ? overrideText : inputTextRef.current;
    if (!textToEvaluate.trim() && !currentImage) return;

    // Command intercept: fail-safe instant access to settings via chat
    const lowerTrim = textToEvaluate.trim().toLowerCase();
    if (lowerTrim === '/settings' || lowerTrim === 'settings' || lowerTrim === 'open settings' || lowerTrim === '/setting') {
      setInputText('');
      navigation.navigate('Settings');
      return;
    }
    
    presenceService.onMessageSent();
    
    // If only image is sent with no text, use a meaningful placeholder so backend min(1) passes
    const textToSend = textToEvaluate.trim() || '📷 (image attached)';
    sendMessage(textToSend, currentImage?.base64, currentImage?.uri);
    // Only clear input draft if the user didn't tap an external prompt/option chip
    if (typeof overrideText !== 'string') {
      setInputText('');
    }
    setSelectedImage(null);
    isNearBottomRef.current = true;
    setNewMessagesWhileScrolled(0);
    requestAnimationFrame(() => {
      flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
    });
  }, [sendMessage]);

  const handlePickImage = useCallback(() => {
    Alert.alert(
      "Share Image",
      "Choose a photo to share with Nova",
      [
        {
          text: "Camera",
          onPress: async () => {
            const permissionResult = await ImagePicker.requestCameraPermissionsAsync();
            if (permissionResult.granted === false) {
              Alert.alert("Permission required", "You need to allow camera access to take a photo.");
              return;
            }
            const result = await ImagePicker.launchCameraAsync({
              base64: true,
              quality: 0.5,
            });
            if (!result.canceled && result.assets[0].base64) {
              setSelectedImage({ uri: result.assets[0].uri, base64: result.assets[0].base64 });
            }
          }
        },
        {
          text: "Gallery",
          onPress: async () => {
            const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (permissionResult.granted === false) {
              Alert.alert("Permission required", "You need to allow gallery access to pick a photo.");
              return;
            }
            const result = await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              base64: true,
              quality: 0.5,
            });
            if (!result.canceled && result.assets[0].base64) {
              setSelectedImage({ uri: result.assets[0].uri, base64: result.assets[0].base64 });
            }
          }
        },
        { text: "Cancel", style: "cancel" }
      ]
    );
  }, []);

  const renderItem = useCallback(({ item, index }: { item: Message, index: number }) => {
    const isUser = item.role === 'user';
    
    let StatusIcon = null;
    if (isUser) {
      if (item.status === 'sending') {
        StatusIcon = (
          <Text style={{ fontSize: 10, color: isOffline ? '#F59E0B' : '#9CA3AF', marginLeft: 4 }}>
            {isOffline ? '🕒 Offline' : '🕒'}
          </Text>
        );
      } else if (item.status === 'error' || item.status === 'failed') {
        StatusIcon = (
          <TouchableOpacity onPress={() => retryMessage(item.id)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={{ fontSize: 10, color: '#EF4444', marginLeft: 4 }}>❌</Text>
          </TouchableOpacity>
        );
      } else if (item.status === 'responded') {
        StatusIcon = <Text style={{ fontSize: 10, color: '#3B82F6', marginLeft: 4 }}>✓✓</Text>;
      } else {
        // 'sent' — delivered
        StatusIcon = <Text style={{ fontSize: 10, color: '#9CA3AF', marginLeft: 4 }}>✓</Text>;
      }
    }
    
    let showDateSeparator = false;
    if (index === displayedMessages.length - 1) {
      showDateSeparator = true;
    } else {
      const prevMessage = displayedMessages[index + 1];
      if (prevMessage && item.timestamp) {
        const currentDate = new Date(item.timestamp).toDateString();
        const prevDate = new Date(prevMessage.timestamp || new Date().toISOString()).toDateString();
        if (currentDate !== prevDate) {
          showDateSeparator = true;
        }
      }
    }
    
    if (developerMode && showDateSeparator && item.timestamp) {
      console.log("Date separator:", formatDateSeparator(item.timestamp));
    }

    return (
      <View>
        {showDateSeparator && item.timestamp && (
          <View style={s.dateSeparatorContainer}>
            <Text style={[s.dateSeparatorText, { backgroundColor: colors.border, color: colors.textSecondary }]}>
              {formatDateSeparator(item.timestamp)}
            </Text>
          </View>
        )}
        <SwipeableBubble item={item} onReply={setReplyingTo}>
          <View style={s.bubbleContainer}>
          {selectedMessageIds.includes(item.id) && (
            <View 
              pointerEvents="none" 
              style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(139, 92, 246, 0.15)', zIndex: 10 }]} 
            />
          )}
          <View style={[s.bubble, item.isSystemMessage ? { backgroundColor: 'transparent', alignSelf: 'center', maxWidth: '90%' } : isUser ? s.userBubble : s.novaBubble]}>
          {!isUser && (
            <View style={s.avatarDot} />
          )}
          <View style={[
            s.bubbleInner,
            isUser
              ? { backgroundColor: colors.userBubble, borderBottomRightRadius: 4, maxWidth: '80%' }
              : { backgroundColor: colors.assistantBubble, borderBottomLeftRadius: 4, maxWidth: '95%', minWidth: '60%', overflow: 'visible' }
          ]}>
            {item.reply_to_content && (
              <View style={{
                backgroundColor: 'rgba(0,0,0,0.15)',
                padding: 8,
                borderRadius: 4,
                marginBottom: 8,
                borderLeftWidth: 3,
                borderLeftColor: '#8B5CF6'
              }}>
                <Text style={{ color: isUser ? colors.buttonText : colors.assistantText, fontSize: 13, opacity: 0.9, fontWeight: '500' }} numberOfLines={1}>
                  {'↩ '}{cleanPreviewText(item.reply_to_content)}
                </Text>
              </View>
            )}
            {/* Attached Image Preview */}
            {(() => {
              const imageUri = item.image_uri 
                || (item.image_base64 ? (item.image_base64.startsWith('data:') ? item.image_base64 : `data:image/jpeg;base64,${item.image_base64}`) : undefined)
                || item.meta?.image_url;
              if (!imageUri) return null;
              return (
                <TouchableOpacity
                  activeOpacity={0.88}
                  onPress={() => setFullScreenImageUri(imageUri)}
                  style={s.bubbleImageWrapper}
                >
                  <Image
                    source={{ uri: imageUri }}
                    style={s.bubbleAttachedImage}
                    resizeMode="cover"
                  />
                  <View style={s.bubbleImageZoomPill}>
                    <Text style={{ fontSize: 10, color: '#fff', fontWeight: '700' }}>🔍 Tap to zoom</Text>
                  </View>
                </TouchableOpacity>
              );
            })()}
            {/* Voice Message Player Card */}
            {(() => {
              const isFallbackOrThinking = isFallbackMessage(item.content);
              const isSubsequentChunk = (item.chunkIndex !== undefined && item.chunkIndex > 1) || (typeof item.id === 'string' && item.id.includes('_part_') && !item.id.endsWith('_part_1'));
              const hasVoiceMessage = !isFallbackOrThinking && !isSubsequentChunk && !!(
                item.is_voice_message ||
                item.meta?.is_voice_message ||
                item.meta?.is_voice_reply ||
                item.audio_uri ||
                item.audio_base64 ||
                item.reply_audio_base64 ||
                item.meta?.audio_base64
              );
              if (!hasVoiceMessage) return null;

              const audioSource = item.audio_uri || item.audio_base64 || item.reply_audio_base64 || item.meta?.audio_base64;
              const duration = item.audio_duration || item.reply_audio_duration || item.meta?.audio_duration || 0;
              const isPlaying = activePlayingId === item.id;
              const isLoading = loadingAudioId === item.id;

              return (
                <View style={{
                  backgroundColor: isUser ? 'rgba(0,0,0,0.22)' : 'rgba(139, 92, 246, 0.15)',
                  borderRadius: 12,
                  padding: 8,
                  marginBottom: 6,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  minWidth: 160,
                }}>
                  <TouchableOpacity
                    onPress={() => handleTogglePlayAudio(item.id, audioSource)}
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 18,
                      backgroundColor: isUser ? '#8B5CF6' : '#22C55E',
                      justifyContent: 'center',
                      alignItems: 'center',
                    }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    {isLoading ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Text style={{ fontSize: 16, color: '#fff', marginLeft: isPlaying ? 0 : 2 }}>
                        {isPlaying ? '⏸' : '▶'}
                      </Text>
                    )}
                  </TouchableOpacity>
                  <View style={{ flex: 1 }}>
                    <Text style={{
                      fontSize: 12,
                      fontWeight: '700',
                      color: isUser ? colors.buttonText : colors.assistantText
                    }}>
                      {isUser ? 'Voice Note' : "Nova's Voice Reply"} 🎙️
                    </Text>
                    <Text style={{
                      fontSize: 11,
                      color: isUser ? 'rgba(255,255,255,0.75)' : colors.textSecondary,
                      marginTop: 2
                    }}>
                      {isPlaying ? (isEarpieceMode ? 'Playing via Earpiece 👂' : 'Playing audio...') : (isLoading ? 'Loading audio...' : (duration ? `${Math.round(duration)}s` : 'Voice recording'))}
                    </Text>
                  </View>
                  {isPlaying && (
                    <TouchableOpacity
                      onPress={() => toggleEarpieceMode()}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 5,
                        borderRadius: 12,
                        backgroundColor: isEarpieceMode ? '#8B5CF6' : (isUser ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.08)'),
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 4,
                      }}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <Text style={{ fontSize: 13 }}>{isEarpieceMode ? '👂' : '🔊'}</Text>
                      <Text style={{
                        fontSize: 11,
                        fontWeight: '700',
                        color: isEarpieceMode ? '#fff' : (isUser ? colors.buttonText : colors.assistantText)
                      }}>
                        {isEarpieceMode ? 'Ear' : 'Speaker'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })()}
            {item.isSystemMessage ? (
              <Text style={{ color: '#888', fontSize: 13, fontStyle: 'italic', textAlign: 'center', paddingHorizontal: 8, paddingVertical: 4 }}>
                {item.content}
              </Text>
            ) : !isUser ? (
              <SmartMarkdown
                content={item.content}
                colors={colors}
                onLongPress={() => toggleSelectMessage(item.id)}
                onPress={() => {
                  if (isSelectionMode) {
                    toggleSelectMessage(item.id);
                  } else if (item.meta?.is_corrected || (item.meta?.versions && item.meta.versions.length > 1)) {
                    setVersionModalMessage(item);
                  }
                }}
                mdStyle={assistantMdStyle}
                mdRules={assistantMdRules}
              />
            ) : (
              (() => {
                const isImageOnlyPlaceholder = (
                  item.content === '📷 (image attached)' ||
                  item.content === '📷 [Photo]' ||
                  item.content === '📷 [Image]' ||
                  item.content.trim() === ''
                );
                const hasImage = !!(
                  item.image_uri ||
                  item.image_base64 ||
                  item.meta?.image_url
                );
                if (hasImage && isImageOnlyPlaceholder) return null;

                return (
                  <Pressable
                    onLongPress={() => toggleSelectMessage(item.id)}
                    onPress={() => {
                      if (isSelectionMode) {
                        toggleSelectMessage(item.id);
                      }
                    }}
                  >
                    <Text style={[
                      s.messageText,
                      { color: colors.buttonText }
                    ]}>
                      {item.content}
                    </Text>
                  </Pressable>
                );
              })()
            )}
            <View style={s.timestampContainer}>
              {!isUser && (item.meta?.is_corrected || (item.meta?.versions && item.meta.versions.length > 1)) && (
                <TouchableOpacity
                  onPress={() => setVersionModalMessage(item)}
                  style={s.versionBadge}
                  activeOpacity={0.7}
                >
                  <Text style={s.versionBadgeText}>
                    ✨ Aligned {item.meta?.versions && item.meta.versions.length > 1 ? `(v${item.meta.versions.length})` : ''}
                  </Text>
                </TouchableOpacity>
              )}
              {item.chunkIndex && item.chunkTotal && (
                <Text style={[
                  s.chunkIndicatorText,
                  isUser ? { color: colors.buttonText, opacity: 0.5 } : { color: colors.assistantText, opacity: 0.4 }
                ]}>
                  {item.chunkIndex}/{item.chunkTotal}
                </Text>
              )}
              <Text style={[
                s.timestampText,
                isUser ? { color: colors.buttonText, opacity: 0.7 } : { color: colors.assistantText, opacity: 0.6 }
              ]}>
                {formatTime(item.timestamp)}
              </Text>
              {isUser && StatusIcon}
            </View>
            {isUser && (item.status === 'error' || item.status === 'failed') && (
              <TouchableOpacity
                style={s.retryButton}
                onPress={() => retryMessage(item.id)}
                activeOpacity={0.7}
              >
                <Text style={s.retryText}>↺ Tap to retry</Text>
              </TouchableOpacity>
            )}
            </View>
          </View>
          
          {/* Nova's Mind - Thoughts Panel */}
          {!isUser && item.hasThoughts && (
            <View style={{ marginLeft: 14 }}>
              <ThoughtBubble messageId={item.id} />
            </View>
          )}

          {item.user_reaction && (
            <View style={[s.reactionBadge, { marginLeft: 14 }]}>
              <Text style={s.reactionText}>
                {item.user_reaction === 'THUMBS_UP' ? '👍' : item.user_reaction === 'THUMBS_DOWN' ? '👎' : '❤️'}
              </Text>
            </View>
          )}
          
          {(() => {
            if (!item.options || item.options.length === 0 || isUser) return null;
            // Only show option chips on the latest assistant message if no newer user reply exists
            const isNewestAssistant = displayedMessages[0]?.role === 'assistant';
            if (!isNewestAssistant) return null;

            // If it's a multi-part chunk, only render options on the final part
            const isFinalChunk = !item.chunkTotal || item.chunkIndex === item.chunkTotal;
            if (index === 0 && isFinalChunk) {
              return (
                <View style={s.optionsContainer}>
                  {item.options.map((option, idx) => (
                    <TouchableOpacity
                      key={idx}
                      style={s.optionChip}
                      onPress={() => handleSend(option)}
                      activeOpacity={0.7}
                    >
                      <Text style={s.optionText}>{option}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              );
            }
            return null;
          })()}
          </View>
        </SwipeableBubble>
      </View>
    );
  }, [retryMessage, colors, displayedMessages, developerMode, selectedMessageIds, isSelectionMode, toggleSelectMessage, handleSend, setReplyingTo, setVersionModalMessage, assistantMdStyle, assistantMdRules]);

  if (!isHydrated) {
    return (
      <View style={[s.centerContainer, { backgroundColor: colors.background }]}>
        <NovaLoader />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardAvoidingView
        style={[s.container, { backgroundColor: colors.background }]}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
        <SafeAreaView style={[s.safeArea, { backgroundColor: colors.background }]} edges={['top']}>
          <OfflineBanner visible={isOffline} />
        {/* Header */}
        {isSelectionMode ? (
          <View style={[s.header, { borderBottomColor: colors.border, backgroundColor: 'rgba(139, 92, 246, 0.1)' }]}>
            <View style={s.headerLeft}>
              <TouchableOpacity onPress={() => setSelectedMessageIds([])} style={s.headerBtn}>
                <Text style={[s.headerBtnText, { color: colors.textPrimary }]}>✕</Text>
              </TouchableOpacity>
              <Text style={[s.headerTitle, { color: colors.textPrimary, marginLeft: 8 }]}>{selectedMessageIds.length} Selected</Text>
            </View>
            <View style={s.headerRight}>
              <TouchableOpacity onPress={async () => {
                const selectedMsgs = messages
                  .filter(m => selectedMessageIds.includes(m.id))
                  .map(m => m.content)
                  .join('\n\n');
                if (selectedMsgs) {
                  await Clipboard.setStringAsync(selectedMsgs);
                  const count = selectedMessageIds.length;
                  setSelectedMessageIds([]);
                  showCopyToast(`${count} ${count === 1 ? 'message' : 'messages'} copied`);
                }
              }} style={s.headerBtn}>
                <Text style={s.headerBtnText}>📋</Text>
              </TouchableOpacity>
              {selectedMessageIds.length === 1 && (
                <TouchableOpacity onPress={() => {
                  const msg = messages.find(m => m.id === selectedMessageIds[0]);
                  if (msg) {
                    setReplyingTo(msg);
                    inputRef.current?.focus();
                  }
                  setSelectedMessageIds([]);
                }} style={s.headerBtn}>
                  <Text style={s.headerBtnText}>↩️</Text>
                </TouchableOpacity>
              )}
              {selectedMessageIds.length === 1 && (
                <View style={{ flexDirection: 'row', marginLeft: 8 }}>
                  {['👍', '👎', '❤️'].map(reaction => (
                    <TouchableOpacity
                      key={reaction}
                      onPress={() => {
                        const rMap: any = { '👍': 'THUMBS_UP', '👎': 'THUMBS_DOWN', '❤️': 'LIKE' };
                        updateMessageReaction(selectedMessageIds[0], rMap[reaction]);
                        setSelectedMessageIds([]);
                      }}
                      style={[s.headerBtn, { paddingHorizontal: 6 }]}
                    >
                      <Text style={s.headerBtnText}>{reaction}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              {selectedMessageIds.length === 1 && (
                <TouchableOpacity onPress={() => {
                  const msg = messages.find(m => m.id === selectedMessageIds[0]);
                  if (msg) {
                    setInputText(msg.content);
                    setTimeout(() => inputRef.current?.focus(), 50);
                  }
                  setSelectedMessageIds([]);
                }} style={s.headerBtn}>
                  <Text style={s.headerBtnText}>✏️</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        ) : (
          <View style={[s.header, { borderBottomColor: colors.border, backgroundColor: colors.card }]}>
            <TouchableOpacity onPress={() => navigation.navigate('Settings')} style={s.headerLeft} activeOpacity={0.7} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
              <View style={s.novaAvatar}>
                <Text style={s.novaAvatarText}>N</Text>
              </View>
              <View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Text style={[s.headerTitle, { color: colors.textPrimary }]}>Nova</Text>
                  <Text style={{ fontSize: 12, color: colors.textSecondary }}>⚙️</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 1 }}>
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#22C55E', marginRight: 4 }} />
                  <Text style={{ fontSize: 10, color: colors.textSecondary }}>online</Text>
                </View>
              </View>
            </TouchableOpacity>
            <View style={s.headerRight}>
              {/* Settings Pill Button - Always Visible First */}
              <TouchableOpacity
                onPress={() => navigation.navigate('Settings')}
                style={[s.headerBtn, {
                  backgroundColor: 'rgba(139, 92, 246, 0.2)',
                  borderColor: '#8B5CF6',
                  borderWidth: 1,
                  borderRadius: 12,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 3,
                }]}
                hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                accessibilityLabel="Open Settings"
              >
                <Text style={{ fontSize: 13 }}>⚙️</Text>
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textPrimary }}>Settings</Text>
              </TouchableOpacity>

              {/* WhatsApp-style Voice Call Button */}
              <TouchableOpacity
                onPress={() => setIsVoiceModeVisible(true)}
                style={[s.headerBtn, {
                  backgroundColor: 'rgba(34, 197, 94, 0.15)',
                  borderColor: '#22C55E',
                  borderWidth: 1,
                  borderRadius: 12,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 3,
                }]}
                hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              >
                <Text style={{ fontSize: 13 }}>📞</Text>
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#22C55E' }}>Call</Text>
              </TouchableOpacity>

              {/* New Chat Button */}
              <TouchableOpacity onPress={() => {
                Alert.alert(
                  "New Chat",
                  "Start a fresh conversation? Your old messages are safely saved.",
                  [
                    { text: "Cancel", style: "cancel" },
                    { text: "Start", onPress: () => {
                      setIsSearchActive(false);
                      setSearchQuery('');
                      setSelectedMessageIds([]);
                      setReplyingTo(null);
                      useChatStore.getState().startNewConversation();
                    }}
                  ]
                );
              }} style={s.headerBtn} hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}>
                <Text style={s.headerBtnText}>✨</Text>
              </TouchableOpacity>

              {/* Overflow Menu: Brain Graph, Lifestyle, Search, Settings */}
              <TouchableOpacity
                onPress={() => {
                  Alert.alert(
                    "Nova Menu",
                    "Choose an option:",
                    [
                      { text: "⚙️ Settings & Voiceprint", onPress: () => navigation.navigate('Settings') },
                      { text: "🧠 Brain Knowledge Graph", onPress: () => (navigation as any).navigate('Brain', { screen: 'Graph' }) },
                      { text: "🌟 Lifestyle & Daily Feed", onPress: () => setIsLifestyleModalVisible(true) },
                      { text: isSearchActive ? "❌ Close Search" : "🔍 Search Messages", onPress: () => {
                        setIsSearchActive(prev => !prev);
                        if (isSearchActive) setSearchQuery('');
                      }},
                      { text: "Close", style: "cancel" }
                    ]
                  );
                }}
                style={[s.headerBtn, { paddingHorizontal: 6 }]}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              >
                <Text style={[s.headerBtnText, { fontSize: 18, fontWeight: 'bold' }]}>⋮</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Live In-Chat Search Bar */}
        {isSearchActive && (
          <View style={[s.searchBarContainer, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
            <Text style={{ fontSize: 14, marginRight: 6 }}>🔍</Text>
            <TextInput
              style={[s.searchInput, { color: colors.textPrimary }]}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search chat (workout, notes, schedule)..."
              placeholderTextColor={colors.placeholder}
              autoFocus
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={[s.searchBadge, { backgroundColor: 'rgba(139, 92, 246, 0.15)' }]}>
                  <Text style={{ fontSize: 11, color: '#8B5CF6', fontWeight: '700' }}>
                    {displayedMessages.length} {displayedMessages.length === 1 ? 'match' : 'matches'}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setSearchQuery('')}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  style={{ padding: 4 }}
                >
                  <Text style={{ fontSize: 14, color: colors.textSecondary }}>✕</Text>
                </TouchableOpacity>
              </View>
            )}
            <TouchableOpacity
              onPress={() => {
                setIsSearchActive(false);
                setSearchQuery('');
              }}
              style={{ marginLeft: 8, paddingVertical: 4, paddingHorizontal: 6 }}
            >
              <Text style={{ fontSize: 13, color: '#8B5CF6', fontWeight: '600' }}>Close</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Diagnostics Card */}
        {developerMode && diagnostics && (
          <View style={{
            position: 'absolute', top: 80, right: 16, zIndex: 100,
            backgroundColor: 'rgba(0,0,0,0.8)', padding: 10, borderRadius: 8,
            borderWidth: 1, borderColor: '#8B5CF6'
          }}>
            <Text style={{ color: '#0f0', fontSize: 10, fontWeight: 'bold' }}>DEV DIAGNOSTICS</Text>
            <Text style={{ color: '#fff', fontSize: 10 }}>API: {diagnostics.apiCount}</Text>
            <Text style={{ color: '#fff', fontSize: 10 }}>Store: {diagnostics.storeCount}</Text>
            <Text style={{ color: '#fff', fontSize: 10 }}>Rendered: {messages.length}</Text>
            <Text style={{ color: '#fff', fontSize: 10 }}>Oldest: {diagnostics.oldestTimestamp ? new Date(diagnostics.oldestTimestamp).toDateString() : 'N/A'}</Text>
            <Text style={{ color: '#fff', fontSize: 10 }}>Newest: {diagnostics.newestTimestamp ? new Date(diagnostics.newestTimestamp).toDateString() : 'N/A'}</Text>
            <Text style={{ color: '#fff', fontSize: 8 }}>User: {diagnostics.activeUserId}</Text>
            <Text style={{ color: '#fff', fontSize: 8 }}>Conv: {diagnostics.activeConversationId}</Text>
          </View>
        )}
        {/* Messages Container */}
        <View style={{ flex: 1 }}>
          {displayedMessages.length === 0 && !isSearchActive ? (
            <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ paddingBottom: 32 }}
              >
                <LifestyleOnboardingHub
                  colors={colors}
                  onSelectPrompt={(prompt) => handleSend(prompt)}
                  onCustomize={(prompt) => {
                    setInputText(prompt);
                    inputRef.current?.focus();
                  }}
                />
              </ScrollView>
            </TouchableWithoutFeedback>
          ) : (
            <FlatList
              ref={flatListRef}
              inverted
              data={displayedMessages}
              showsVerticalScrollIndicator={false}
              keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
              extraData={`${displayedMessages.length}_${selectedMessageIds.join(',')}_${isTyping ? '1' : '0'}`}
              keyExtractor={(item) => item.id}
              renderItem={renderItem}
              contentContainerStyle={s.listContent}
              onScroll={handleScroll}
              scrollEventThrottle={16}
              onContentSizeChange={(w, h) => {
                setMainWidths(prev => ({ ...prev, content: h }));
                logEvent('ON_CONTENT_SIZE_CHANGE');
                if (isInitialScrollRef.current) {
                  if (messages.length > 0) {
                    isInitialScrollRef.current = false;
                    logEvent('INITIAL_SCROLL_COMPLETED');
                  }
                } else if (isNearBottomRef.current) {
                  logEvent('SCROLL_TO_END_CALLED');
                  flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
                }
              }}
              onLayout={(e) => {
                const layoutHeight = e.nativeEvent.layout.height;
                setMainWidths(prev => ({ ...prev, view: layoutHeight }));
                logEvent('ON_LAYOUT');
              }}
              removeClippedSubviews
              windowSize={10}
              initialNumToRender={15}
              maxToRenderPerBatch={5}
              updateCellsBatchingPeriod={50}
              onEndReached={() => {
                // In an inverted list, "end" is visually the TOP = oldest messages
                if (hasMoreMessages && !isLoadingMore && !isSearchActive) {
                  loadOlderMessages();
                }
              }}
              onEndReachedThreshold={0.3}
              ListFooterComponent={
                isLoadingMore ? (
                  <View style={{ paddingVertical: 16, alignItems: 'center' }}>
                    <ActivityIndicator size="small" color="#8B5CF6" />
                    <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 6 }}>Loading older messages...</Text>
                  </View>
                ) : null
              }
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                isSearchActive && searchQuery.trim() ? (
                  <View style={{ transform: [{ scaleY: -1 }], padding: 32, alignItems: 'center' }}>
                    <Text style={{ fontSize: 32, marginBottom: 8 }}>🔍</Text>
                    <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '700', marginBottom: 4 }}>
                      No messages found
                    </Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center' }}>
                      No messages matching "{searchQuery}". Try another keyword or clear search.
                    </Text>
                  </View>
                ) : null
              }
            />
          )}

          {/* Custom Main Chat Scrollbar */}
          {mainWidths.content > mainWidths.view && (
            <View style={{
              position: 'absolute',
              right: 2,
              top: 4,
              bottom: 4,
              width: 6,
              backgroundColor: colors.background === '#1A1A1A' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)',
              borderRadius: 3,
              pointerEvents: 'none',
              zIndex: 10
            }}>
              <Animated.View style={{
                position: 'absolute',
                bottom: 0,
                width: '100%',
                height: Math.max((mainWidths.view / mainWidths.content) * mainWidths.view, 40),
                backgroundColor: colors.background === '#1A1A1A' ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.3)',
                borderRadius: 3,
                transform: [{
                  translateY: mainScrollY.interpolate({
                    inputRange: [0, Math.max(mainWidths.content - mainWidths.view, 1)],
                    outputRange: [0, -Math.max(mainWidths.view - Math.max((mainWidths.view / mainWidths.content) * mainWidths.view, 40), 0)],
                    extrapolate: 'clamp',
                  })
                }]
              }} />
            </View>
          )}



          {/* Scroll to Bottom FAB */}
          {showScrollDown && (
            <Animated.View style={s.scrollDownFabContainer}>
              <TouchableOpacity
                onPress={() => {
                  setNewMessagesWhileScrolled(0);
                  flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
                }}
                style={[s.scrollDownFab, { backgroundColor: colors.background === '#1A1A1A' ? '#2A2A2A' : '#FFFFFF', borderColor: colors.border }]}
                activeOpacity={0.85}
              >
                <Text style={{ fontSize: 20, color: colors.textSecondary, marginTop: -2 }}>↓</Text>
                {newMessagesWhileScrolled > 0 && (
                  <View style={s.fabNewBadge}>
                    <Text style={s.fabNewBadgeText}>
                      {newMessagesWhileScrolled > 9 ? '9+' : newMessagesWhileScrolled}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            </Animated.View>
          )}
        </View>

        {/* Live Thinking & Typing indicator */}
        {isTyping && <LiveThinkingIndicator />}

        {/* Reply Preview */}
        {replyingTo && (
          <View style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: 'rgba(255,255,255,0.05)',
            paddingHorizontal: 16,
            paddingVertical: 10,
            borderTopWidth: 1,
            borderTopColor: colors.border,
            borderLeftWidth: 4,
            borderLeftColor: '#8B5CF6'
          }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#8B5CF6', fontSize: 12, fontWeight: 'bold', marginBottom: 2 }}>
                Replying to {replyingTo.role === 'user' ? 'Yourself' : 'Nova'}
              </Text>
              <Text style={{ color: colors.textPrimary, fontSize: 13, opacity: 0.8 }} numberOfLines={1}>
                {cleanPreviewText(replyingTo.content)}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setReplyingTo(null)} style={{ padding: 8 }}>
              <Text style={{ color: colors.textSecondary, fontSize: 16 }}>✕</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Smart Quick Actions Bar */}
        <View style={s.quickActionsContainer}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={s.quickActionsScroll}
          >
            {QUICK_ACTION_CHIPS.map(chip => (
              <TouchableOpacity
                key={chip.id}
                style={[s.quickActionChip, { backgroundColor: 'rgba(139, 92, 246, 0.12)', borderColor: 'rgba(139, 92, 246, 0.28)' }]}
                onPress={() => {
                  if ((chip as any).isModal) {
                    setIsLifestyleModalVisible(true);
                  } else if (chip.isNavigation) {
                    (navigation as any).navigate('Brain', { screen: 'Graph' });
                  } else if (chip.prefix) {
                    setInputText(prev => {
                      const trimmed = prev.trim();
                      if (!trimmed) return chip.prefix;
                      // Cleanly replace any existing known quick action prefix
                      for (const p of ALL_QUICK_PREFIXES) {
                        if (trimmed.startsWith(p)) {
                          const customSuffix = trimmed.slice(p.length).trim();
                          return customSuffix ? `${chip.prefix}${customSuffix}` : chip.prefix;
                        }
                      }
                      return `${chip.prefix}${trimmed}`;
                    });
                    presenceService.onTypingStart();
                    inputRef.current?.focus();
                  }
                }}
                activeOpacity={0.7}
              >
                <Text style={{ fontSize: 13, marginRight: 5 }}>{chip.icon}</Text>
                <Text style={[s.quickActionText, { color: '#C4B5FD' }]}>{chip.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Input */}
        <View style={{ paddingHorizontal: 8, paddingBottom: isKeyboardVisible ? 6 : Math.max(insets.bottom, 8) }}>
          {selectedImage && (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8, marginLeft: 8 }}>
              <TouchableOpacity
                activeOpacity={0.9}
                onPress={() => setFullScreenImageUri(selectedImage.uri)}
                style={{ position: 'relative', borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: '#8B5CF6' }}
              >
                <Image source={{ uri: selectedImage.uri }} style={{ width: 68, height: 68, borderRadius: 9 }} />
                <View style={{ position: 'absolute', bottom: 2, right: 2, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 4, paddingVertical: 1, borderRadius: 4 }}>
                  <Text style={{ fontSize: 9, color: '#fff', fontWeight: '700' }}>🔍 Preview</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                style={{
                  marginLeft: 10,
                  backgroundColor: 'rgba(239, 68, 68, 0.15)',
                  borderColor: 'rgba(239, 68, 68, 0.4)',
                  borderWidth: 1,
                  borderRadius: 14,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  flexDirection: 'row',
                  alignItems: 'center',
                }}
                onPress={() => setSelectedImage(null)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Text style={{ color: '#EF4444', fontSize: 11, fontWeight: 'bold' }}>✕ Remove</Text>
              </TouchableOpacity>
            </View>
          )}
          {isRecording ? (
            <View style={[s.inputContainer, { borderTopColor: colors.border, backgroundColor: 'rgba(239, 68, 68, 0.08)', paddingVertical: 10 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: 8, paddingLeft: 6 }}>
                <Text style={{ fontSize: 16 }}>🔴</Text>
                <Text style={{ color: '#EF4444', fontWeight: '700', fontSize: 15 }}>
                  Recording {Math.floor(recordingSeconds / 60).toString().padStart(2, '0')}:{(recordingSeconds % 60).toString().padStart(2, '0')}
                </Text>
              </View>
              <TouchableOpacity
                onPress={cancelVoiceRecording}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 18,
                  backgroundColor: 'rgba(239, 68, 68, 0.15)',
                  marginRight: 8,
                }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={{ color: '#EF4444', fontWeight: '600', fontSize: 13 }}>✕ Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={stopAndSendVoiceRecording}
                style={[s.sendBtn, { backgroundColor: '#8B5CF6' }]}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={s.sendBtnText}>↑</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={[s.inputContainer, { borderTopColor: colors.border }]}>
              <TouchableOpacity onPress={handlePickImage} style={{ padding: 10 }}>
                <Text style={{ fontSize: 24 }}>👁️</Text>
              </TouchableOpacity>
              {/* Mic button — Records voice message directly */}
              <TouchableOpacity
                onPress={startVoiceRecording}
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  backgroundColor: 'rgba(139, 92, 246, 0.22)',
                  borderWidth: 1,
                  borderColor: '#8B5CF6',
                  justifyContent: 'center',
                  alignItems: 'center',
                  marginBottom: 2,
                }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={{ fontSize: 20 }}>🎙️</Text>
              </TouchableOpacity>
              <View style={{ flex: 1, position: 'relative', justifyContent: 'center' }}>
                <TextInput
                  ref={inputRef}
                  style={[s.input, { color: colors.textPrimary, backgroundColor: colors.inputBg, marginLeft: 4, paddingRight: inputText ? 36 : 16 }]}
                  value={inputText}
                  onChangeText={(text) => {
                    setInputText(text);
                    presenceService.onTypingStart();
                  }}
                  onFocus={() => {
                    presenceService.onTypingStart();
                    setTimeout(() => {
                      flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
                    }, 100);
                  }}
                  placeholder="Message Nova..."
                  placeholderTextColor={colors.placeholder}
                  multiline
                  maxLength={2000}
                  textAlignVertical="top"
                />
                {inputText.length > 0 && (
                  <TouchableOpacity
                    style={s.clearInputBtn}
                    onPress={() => setInputText('')}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={{ color: colors.textSecondary, fontSize: 14 }}>✕</Text>
                  </TouchableOpacity>
                )}
              </View>
              {inputText.length > 1800 && (
                <Text style={[s.charCountText, { color: inputText.length >= 2000 ? '#EF4444' : '#F59E0B' }]}>
                  {inputText.length}/2000
                </Text>
              )}
              {isTyping && !inputText.trim() && !selectedImage ? (
                <TouchableOpacity
                  style={[s.sendBtn, s.stopBtn]}
                  onPress={() => abortGeneration()}
                  activeOpacity={0.8}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <View style={s.stopIconSquare} />
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={[s.sendBtn, !inputText.trim() && !selectedImage && s.sendBtnDisabled]}
                  onPress={() => handleSend()}
                  disabled={!inputText.trim() && !selectedImage}
                >
                  <Text style={s.sendBtnText}>↑</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
        </SafeAreaView>
      </KeyboardAvoidingView>

      {/* Nova Voice Mode Overlay */}
      <VoiceMode
        visible={isVoiceModeVisible}
        onClose={() => {
          setIsVoiceModeVisible(false);
          setTimeout(() => {
            hydrateMessages();
          }, 600);
        }}
      />

      {/* ── Message Version History & Branching Modal ── */}
      <Modal
        visible={!!versionModalMessage}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setVersionModalMessage(null)}
      >
        <View style={s.versionModalOverlay}>
          <View style={[s.versionModalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {/* Header */}
            <View style={s.versionModalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ fontSize: 18 }}>✨</Text>
                <Text style={[s.versionModalTitle, { color: colors.textPrimary }]}>
                  Reply Version History
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setVersionModalMessage(null)}
                style={s.versionModalCloseBtn}
              >
                <Text style={{ color: colors.textSecondary, fontSize: 16, fontWeight: 'bold' }}>✕</Text>
              </TouchableOpacity>
            </View>

            {/* Autonomous Green Seal Polish Indicator */}
            {versionModalMessage?.meta?.is_corrected && (
              <View style={s.versionAlertBox}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ fontSize: 16 }}>🛡️</Text>
                  <Text style={s.versionAlertTitle}>
                    Autonomous Tri-Pass Clearance & Green Seal
                  </Text>
                </View>
                <Text style={s.versionAlertDesc}>
                  Watchtower verified area memories, deep neural connections, and voice continuity.
                </Text>
              </View>
            )}

            {/* Versions List */}
            <ScrollView style={{ maxHeight: 300 }} showsVerticalScrollIndicator={false}>
              {(versionModalMessage?.meta?.versions || [
                {
                  version: 1,
                  content: versionModalMessage?.content || '',
                  timestamp: versionModalMessage?.timestamp || '',
                  reason: 'Current Reply'
                }
              ]).map((v, idx) => {
                const totalVersions = versionModalMessage?.meta?.versions?.length || 1;
                const activeIndex = versionModalMessage?.meta?.active_version_index ?? (totalVersions - 1);
                const isActive = activeIndex === idx;
                return (
                  <View
                    key={idx}
                    style={[
                      s.versionItemCard,
                      { borderColor: isActive ? '#8B5CF6' : colors.border },
                      isActive && { backgroundColor: 'rgba(139, 92, 246, 0.08)' }
                    ]}
                  >
                    <View style={s.versionItemHeader}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={[s.versionBadgeChip, isActive ? { backgroundColor: '#8B5CF6', color: '#fff' } : { backgroundColor: colors.border, color: colors.textSecondary }]}>
                          v{v.version || idx + 1}
                        </Text>
                        <Text style={[s.versionItemLabel, { color: colors.textPrimary }]}>
                          {idx === 0 ? 'Initial Response' : 'Autonomously Aligned'}
                        </Text>
                      </View>
                      {isActive && (
                        <Text style={{ fontSize: 12, fontWeight: '700', color: '#8B5CF6' }}>
                          ACTIVE
                        </Text>
                      )}
                    </View>

                    <Text style={[s.versionItemContent, { color: colors.textPrimary }]}>
                      {v.content}
                    </Text>

                    {v.clean_label ? (
                      <Text style={[s.versionReasonText, { color: colors.textSecondary }]}>
                        ✨ {v.clean_label}
                      </Text>
                    ) : idx === 0 ? (
                      <Text style={[s.versionReasonText, { color: colors.textSecondary }]}>
                        ⚡ Initial Rapid Response
                      </Text>
                    ) : (
                      <Text style={[s.versionReasonText, { color: colors.textSecondary }]}>
                        ✨ Autonomous Tri-Pass Refinement (Green Seal)
                      </Text>
                    )}

                    {!isActive && (
                      <TouchableOpacity
                        style={[s.versionSwitchBtn, { borderColor: '#8B5CF6' }]}
                        onPress={async () => {
                          if (versionModalMessage) {
                            await switchMessageVersion(versionModalMessage.id, idx);
                            setVersionModalMessage(null);
                          }
                        }}
                      >
                        <Text style={{ color: '#8B5CF6', fontSize: 13, fontWeight: '600' }}>
                          Switch to this version
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}
            </ScrollView>

            {/* Branching & Regenerate Footer */}
            <View style={s.versionModalFooter}>
              <TouchableOpacity
                style={[s.regenerateBranchBtn, { backgroundColor: '#8B5CF6' }]}
                onPress={async () => {
                  if (versionModalMessage) {
                    const targetId = versionModalMessage.id;
                    setVersionModalMessage(null);
                    await regenerateBranch(targetId);
                  }
                }}
              >
                <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700' }}>
                  🌱 Try Another Branch (Regenerate)
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Full-Screen Image Viewer Modal ── */}
      <Modal
        visible={!!fullScreenImageUri}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setFullScreenImageUri(null)}
      >
        <View style={s.fullScreenImageOverlay}>
          <SafeAreaView style={{ flex: 1, width: '100%' }}>
            <View style={s.fullScreenImageHeader}>
              <TouchableOpacity
                onPress={() => setFullScreenImageUri(null)}
                style={s.fullScreenImageCloseBtn}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Text style={{ color: '#fff', fontSize: 18, fontWeight: 'bold' }}>✕</Text>
              </TouchableOpacity>
            </View>
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
              {fullScreenImageUri && (
                <Image
                  source={{ uri: fullScreenImageUri }}
                  style={{ width: '92%', height: '82%', borderRadius: 12 }}
                  resizeMode="contain"
                />
              )}
            </View>
          </SafeAreaView>
        </View>
      </Modal>

      {/* ── Interactive Lifestyle Hub Modal ── */}
      <Modal
        visible={isLifestyleModalVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setIsLifestyleModalVisible(false)}
      >
        <View style={s.lifestyleModalOverlay}>
          <View style={[s.lifestyleModalContent, { backgroundColor: colors.background === '#1A1A1A' ? '#1E1E2E' : '#F9FAFB', borderColor: colors.border }]}>
            <View style={s.lifestyleModalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ fontSize: 20 }}>🌟</Text>
                <Text style={[s.lifestyleModalTitle, { color: colors.textPrimary }]}>Choose Your Lifestyle Mode</Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsLifestyleModalVisible(false)}
                style={s.lifestyleModalCloseBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={{ color: colors.textSecondary, fontSize: 16, fontWeight: '700' }}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
              <LifestyleOnboardingHub
                colors={colors}
                isInModal={true}
                onSelectPrompt={(prompt) => {
                  setIsLifestyleModalVisible(false);
                  handleSend(prompt);
                }}
                onCustomize={(prompt) => {
                  setIsLifestyleModalVisible(false);
                  setInputText(prompt);
                  setTimeout(() => inputRef.current?.focus(), 100);
                }}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ── Floating Copy Confirmation Toast ── */}
      {copyToastText && (
        <View pointerEvents="none" style={s.floatingToastContainer}>
          <View style={s.floatingToastInner}>
            <Text style={s.floatingToastText}>✓ {copyToastText}</Text>
          </View>
        </View>
      )}

      {/* ── WhatsApp-style Earpiece Blackout Screen Shield ── */}
      <Modal
        visible={isEarpieceMode && !!activePlayingId}
        animationType="fade"
        transparent={false}
        statusBarTranslucent
        onRequestClose={() => toggleEarpieceMode(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={resetShieldHudTimer}
          style={{
            flex: 1,
            backgroundColor: '#000000',
            justifyContent: 'center',
            alignItems: 'center',
            paddingHorizontal: 24,
          }}
        >
          {isShieldHudVisible ? (
            <View style={{ alignItems: 'center', maxWidth: 320 }}>
              <Text style={{ fontSize: 48, marginBottom: 16 }}>👂</Text>
              <Text style={{ color: '#F4F4F5', fontSize: 18, fontWeight: '700', textAlign: 'center', marginBottom: 8 }}>
                Earpiece Mode Active
              </Text>
              <Text style={{ color: '#71717A', fontSize: 13, textAlign: 'center', lineHeight: 18, marginBottom: 28 }}>
                Screen turned pitch-black to prevent accidental face touches. Audio is routing through your phone receiver.
              </Text>

              <View style={{ flexDirection: 'row', gap: 12 }}>
                <TouchableOpacity
                  onPress={() => toggleEarpieceMode(false)}
                  style={{
                    backgroundColor: '#27272A',
                    paddingVertical: 12,
                    paddingHorizontal: 18,
                    borderRadius: 24,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    borderWidth: 1,
                    borderColor: '#3F3F46',
                  }}
                >
                  <Text style={{ fontSize: 16 }}>🔊</Text>
                  <Text style={{ color: '#FAFAFA', fontWeight: '600', fontSize: 13 }}>Speaker</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    if (activePlayingId) handleTogglePlayAudio(activePlayingId);
                  }}
                  style={{
                    backgroundColor: '#DC2626',
                    paddingVertical: 12,
                    paddingHorizontal: 18,
                    borderRadius: 24,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <Text style={{ fontSize: 16 }}>⏸</Text>
                  <Text style={{ color: '#FFFFFF', fontWeight: '600', fontSize: 13 }}>Pause</Text>
                </TouchableOpacity>
              </View>

              <Text style={{ color: '#52525B', fontSize: 11, marginTop: 24 }}>
                Tap screen to show HUD • Fades to black in 3.5s
              </Text>
            </View>
          ) : null}
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  safeArea: { flex: 1 },
  container: { flex: 1 },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1,
    backgroundColor: 'rgba(255,255,255,0.025)'
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 0 },
  novaAvatar: {
    width: 42, height: 42, borderRadius: 21, backgroundColor: '#8057F5',
    borderWidth: 1, borderColor: 'rgba(196,181,253,0.65)',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#8B5CF6', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.28, shadowRadius: 8, elevation: 4
  },
  novaAvatarText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  headerTitle: { fontSize: 17, fontWeight: '800', letterSpacing: 0.1 },
  headerSubtitle: { fontSize: 11 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headerBtn: { paddingHorizontal: 7, paddingVertical: 6, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  headerBtnText: { fontSize: 17 },
  listContent: { padding: 16, paddingBottom: 8 },
  bubbleContainer: {
    paddingHorizontal: 16,
    paddingVertical: 2,
    marginHorizontal: -16,
  },
  bubble: { flexDirection: 'row', marginVertical: 2, alignItems: 'flex-end' },
  userBubble: { justifyContent: 'flex-end' },
  novaBubble: { justifyContent: 'flex-start', gap: 8 },
  avatarDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#8B5CF6', marginBottom: 6 },
  bubbleInner: { padding: 12, borderRadius: 18 },
  messageText: { fontSize: 16, lineHeight: 22 },
  retryButton: { marginTop: 6 },
  retryText: { color: '#F59E0B', fontSize: 12, fontWeight: '600' },
  typingContainer: {
    flexDirection: 'row', gap: 4, paddingHorizontal: 24, paddingVertical: 8, alignItems: 'center'
  },
  typingDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#8B5CF6' },
  emptyChat: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingTop: 80 },
  emptyChatEmoji: { fontSize: 48, marginBottom: 16 },
  emptyChatText: { fontSize: 22, fontWeight: 'bold', marginBottom: 10 },
  emptyChatSubtext: { fontSize: 15, textAlign: 'center', lineHeight: 22 },
  inputContainer: {
    flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 10,
    marginHorizontal: 6, marginBottom: 4,
    backgroundColor: 'rgba(255,255,255,0.045)',
    borderWidth: 1, borderColor: 'rgba(139,92,246,0.16)',
    borderRadius: 24,
    alignItems: 'flex-end', gap: 8,
    shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.08, shadowRadius: 8, elevation: 2
  },
  input: {
    flex: 1,
    borderRadius: 22, paddingHorizontal: 17, paddingVertical: 13,
    fontSize: 16, minHeight: 48, maxHeight: 124, lineHeight: 22,
    textAlignVertical: 'center',
  },
  sendBtn: {
    width: 42, height: 42, borderRadius: 21, backgroundColor: '#8057F5',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#8057F5', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.3, shadowRadius: 7, elevation: 4
  },
  sendBtnDisabled: {
    backgroundColor: '#333'
  },
  sendBtnText: {
    color: '#fff', fontSize: 20, fontWeight: 'bold'
  },
  dateSeparatorContainer: {
    alignItems: 'center',
    marginVertical: 16,
  },
  stickyDateContainer: {
    position: 'absolute',
    top: 8,
    left: 0,
    right: 0,
    zIndex: 10,
    alignItems: 'center',
  },
  dateSeparatorText: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    fontSize: 12,
    fontWeight: '500',
    overflow: 'hidden'
  },
  timestampContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    marginTop: 4,
    marginLeft: 12,
  },
  timestampText: {
    fontSize: 10,
  },
  chunkIndicatorText: {
    fontSize: 10,
    marginRight: 6,
    fontWeight: '600',
  },
  fenceContainer: {
    backgroundColor: 'rgba(0,0,0,0.05)',
    borderRadius: 8,
    marginVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.1)',
    overflow: 'hidden',
    width: '100%',
  },
  fenceHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.05)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.05)',
  },
  fenceLanguage: {
    fontSize: 12,
    color: '#888',
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  copyButton: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: 'rgba(139, 92, 246, 0.15)',
    borderRadius: 6,
  },
  copyButtonText: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#8B5CF6',
  },
  fenceContent: {
    padding: 12,
  },
  optionsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 8,
    gap: 8,
  },
  optionChip: {
    backgroundColor: 'rgba(139, 92, 246, 0.15)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.3)',
  },
  optionText: {
    color: '#8B5CF6',
    fontSize: 14,
    fontWeight: '600',
  },
  reactionBadge: {
    position: 'absolute',
    bottom: -10,
    right: 10,
    backgroundColor: '#1E1E1E',
    borderRadius: 12,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: '#333',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.5,
    shadowRadius: 1,
  },
  reactionText: {
    fontSize: 12,
  },
  // Version history & Refined badge styles
  versionBadge: {
    backgroundColor: 'rgba(139, 92, 246, 0.18)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    marginRight: 6,
    borderWidth: 0.5,
    borderColor: 'rgba(139, 92, 246, 0.4)',
  },
  versionBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#8B5CF6',
  },
  versionModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  versionModalCard: {
    width: '100%',
    maxWidth: 440,
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
  },
  versionModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  versionModalTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  versionModalCloseBtn: {
    padding: 6,
  },
  versionAlertBox: {
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.25)',
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  versionAlertTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#10B981',
    marginBottom: 2,
  },
  versionAlertDesc: {
    fontSize: 12,
    color: '#6EE7B7',
    lineHeight: 16,
  },
  versionItemCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
  },
  versionItemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  versionBadgeChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    fontSize: 11,
    fontWeight: 'bold',
    overflow: 'hidden',
  },
  versionItemLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  versionItemContent: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 6,
  },
  versionFlawText: {
    fontSize: 12,
    color: '#F59E0B',
    fontStyle: 'italic',
    marginTop: 2,
  },
  versionReasonText: {
    fontSize: 12,
    fontStyle: 'italic',
    marginTop: 2,
  },
  versionSwitchBtn: {
    marginTop: 8,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  versionModalFooter: {
    marginTop: 14,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  regenerateBranchBtn: {
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Quick Actions Bar
  quickActionsContainer: {
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  quickActionsScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 4,
  },
  quickActionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  quickActionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  clearInputBtn: {
    position: 'absolute',
    right: 12,
    top: 10,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  charCountText: {
    fontSize: 10,
    fontWeight: '600',
    alignSelf: 'center',
    marginRight: 4,
  },
  // Lifestyle Onboarding Hub
  lifestyleHubContainer: {
    paddingHorizontal: 12,
    paddingVertical: 24,
    alignItems: 'center',
  },
  lifestyleHero: {
    alignItems: 'center',
    marginBottom: 20,
    paddingHorizontal: 16,
  },
  lifestyleAvatarOrb: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#8B5CF6',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 16,
    elevation: 10,
  },
  lifestyleAvatarText: {
    color: '#fff',
    fontSize: 26,
    fontWeight: 'bold',
  },
  lifestyleTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 0.3,
    marginBottom: 6,
    textAlign: 'center',
  },
  lifestyleSubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 10,
    maxWidth: 320,
  },
  lifestyleStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.25)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 6,
  },
  onlineDotPulse: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#10B981',
  },
  lifestyleStatusText: {
    color: '#6EE7B7',
    fontSize: 11,
    fontWeight: '600',
  },
  categoryScroll: {
    width: '100%',
    marginBottom: 16,
  },
  categoryScrollContent: {
    paddingHorizontal: 4,
    gap: 8,
  },
  catPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  catPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  tracksGrid: {
    width: '100%',
    gap: 12,
  },
  trackCard: {
    width: '100%',
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
  },
  trackCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  trackTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  trackBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
  },
  trackBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  trackDesc: {
    fontSize: 12,
    lineHeight: 16,
    marginBottom: 10,
  },
  promptBox: {
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
    padding: 10,
    borderRadius: 8,
    borderLeftWidth: 3,
    borderLeftColor: '#8B5CF6',
    marginBottom: 12,
  },
  promptPreview: {
    color: '#D1D5DB',
    fontSize: 13,
    fontStyle: 'italic',
    lineHeight: 18,
  },
  trackActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  trackActionBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackActionBtnText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
  },
  trackCustomizeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackCustomizeBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  bubbleImageWrapper: {
    borderRadius: 10,
    overflow: 'hidden',
    marginBottom: 6,
    position: 'relative',
  },
  bubbleAttachedImage: {
    width: 220,
    height: 180,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  bubbleImageZoomPill: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  fullScreenImageOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullScreenImageHeader: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  fullScreenImageCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  searchInput: {
    flex: 1,
    height: 36,
    fontSize: 14,
    paddingHorizontal: 8,
  },
  searchBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  stopBtn: {
    backgroundColor: '#EF4444',
  },
  stopIconSquare: {
    width: 14,
    height: 14,
    backgroundColor: '#fff',
    borderRadius: 2,
  },
  scrollDownFabContainer: {
    position: 'absolute',
    bottom: 12,
    right: 16,
    zIndex: 100,
  },
  scrollDownFab: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 5,
    borderWidth: 1,
  },
  fabNewBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#8B5CF6',
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#fff',
  },
  fabNewBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
  },
  floatingToastContainer: {
    position: 'absolute',
    top: 60,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 999,
  },
  floatingToastInner: {
    backgroundColor: '#1E1E2E',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#8B5CF6',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  floatingToastText: {
    color: '#E0E7FF',
    fontSize: 13,
    fontWeight: '600',
  },
  lifestyleModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'flex-end',
  },
  lifestyleModalContent: {
    height: '85%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderBottomWidth: 0,
    overflow: 'hidden',
  },
  lifestyleModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  lifestyleModalTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  lifestyleModalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
