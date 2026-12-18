import { NextRequest, NextResponse } from 'next/server';
import { createChatCompletion, estimateTokens } from '@/lib/ai/client';
import { getLatestAggregation, getArticlesForAggregation, getAggregationById, Article, Aggregation } from '@/lib/db';
import { parseDigestMeta } from '@/lib/ai/digest';
import { parseReportV2 } from '@/lib/ai/report-types';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

// Maximum tokens for conversation history (leaving room for system prompt + articles + response)
const MAX_CONVERSATION_TOKENS = 6000;
const MAX_CONTEXT_CHARS = 60_000;
const CONTENT_EXCERPT_CHARS = 1500;

function articleContextBlock(article: Article, index: number): string {
  const summary = (article.ai_summary || article.summary || '').trim();
  const usable = article.content && (article.scrape_status === 'ok' || article.scrape_status === 'inline');
  const excerpt = usable ? article.content!.slice(0, CONTENT_EXCERPT_CHARS).replace(/\s+/g, ' ').trim() : '';
  const header = `[${index}] "${article.title}"${article.newsletter ? ` (${article.newsletter})` : ''}`;
  return [header, summary, excerpt ? `Excerpt: ${excerpt}` : ''].filter(Boolean).join('\n');
}

function buildArticleContext(articles: Article[]): { context: string; used: number } {
  const ranked = articles
    .filter(a => !a.is_junk)
    .sort((a, b) => (parseDigestMeta(b.ai_meta)?.importance ?? 0) - (parseDigestMeta(a.ai_meta)?.importance ?? 0));

  const blocks: string[] = [];
  let size = 0;
  for (const article of ranked) {
    const block = articleContextBlock(article, blocks.length + 1);
    if (size + block.length > MAX_CONTEXT_CHARS) {
      if (size > 0) continue;
      blocks.push(block.slice(0, MAX_CONTEXT_CHARS));
      break;
    }
    blocks.push(block);
    size += block.length + 7;
  }
  return { context: blocks.join('\n\n---\n\n'), used: blocks.length };
}

function buildReportContext(aggregation: Aggregation | undefined): { context: string; used: number } {
  const report = parseReportV2(aggregation?.insights ?? null);
  if (!report) return { context: '', used: 0 };
  const blocks = report.topStories.map((story, i) =>
    `[${i + 1}] "${story.headline}"\n${story.summary}\n${story.whyItMatters}\nSources: ${story.sources.map(s => s.title).join('; ')}`
  );
  for (const signals of Object.values(report.signals)) {
    for (const signal of signals) blocks.push(`[${blocks.length + 1}] ${signal.text}`);
  }
  return { context: blocks.join('\n\n---\n\n').slice(0, MAX_CONTEXT_CHARS), used: blocks.length };
}

/**
 * Truncate conversation history to fit within token limit.
 * Keeps the most recent messages, removing older ones from the beginning.
 */
function truncateConversationHistory(
  messages: ChatMessage[],
  maxTokens: number
): { messages: ChatMessage[]; truncated: boolean } {
  // Calculate total tokens
  let totalTokens = messages.reduce(
    (sum, msg) => sum + estimateTokens(msg.content),
    0
  );

  if (totalTokens <= maxTokens) {
    return { messages, truncated: false };
  }

  // Truncate from the beginning, keeping recent messages
  const truncatedMessages = [...messages];
  while (totalTokens > maxTokens && truncatedMessages.length > 1) {
    const removed = truncatedMessages.shift();
    if (removed) {
      totalTokens -= estimateTokens(removed.content);
    }
  }

  console.warn(
    `Conversation history truncated: ${messages.length} -> ${truncatedMessages.length} messages`
  );

  return { messages: truncatedMessages, truncated: true };
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { message, messages, aggregationId } = body;

    // Support both single message (backward compat) and messages array
    let conversationHistory: ChatMessage[] = [];

    if (messages && Array.isArray(messages) && messages.length > 0) {
      // Use the full conversation history
      conversationHistory = messages;
    } else if (message) {
      // Backward compatibility: single message
      conversationHistory = [{ role: 'user', content: message }];
    } else {
      return NextResponse.json(
        { error: 'message or messages array is required' },
        { status: 400 }
      );
    }

    const aggregation = aggregationId ? getAggregationById(parseInt(aggregationId)) : getLatestAggregation();
    const articles = aggregation ? getArticlesForAggregation(aggregation.id) : [];

    let { context: articleContext, used } = buildArticleContext(articles);
    if (used === 0) {
      ({ context: articleContext, used } = buildReportContext(aggregation));
    }

    if (used === 0) {
      return NextResponse.json({
        response: "I don't have any articles to reference yet. Please generate an aggregation first to fetch articles from your newsletters.",
        hasContext: false,
      });
    }

    const systemPrompt = `You are a helpful assistant answering questions about a collection of tech and business news articles.

CRITICAL RULES:
1. ONLY use information from the provided articles below
2. Never make up or infer information not explicitly stated
3. When referencing information, mention which article it comes from (e.g., "According to article [3]...")
4. Be concise and direct in your answers

ARTICLES FOR REFERENCE:
${articleContext}`;

    // Truncate conversation history if too long
    const { messages: truncatedHistory, truncated } = truncateConversationHistory(
      conversationHistory,
      MAX_CONVERSATION_TOKENS
    );

    // Build messages array: system prompt + conversation history
    const chatMessages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
      { role: 'system', content: systemPrompt },
      ...truncatedHistory,
    ];

    const response = await createChatCompletion(chatMessages, {
      maxTokens: 1000,
      temperature: 0.3, // Lower temperature for more factual responses
    });

    return NextResponse.json({
      response,
      hasContext: true,
      articleCount: used,
      conversationTruncated: truncated,
    });
  } catch (error) {
    console.error('Error in chat:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to process message' },
      { status: 500 }
    );
  }
}
