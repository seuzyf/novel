import { GoogleGenAI, Type } from "@google/genai";
import { ChapterOutline, FinalReview, ChatMessage } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const MODEL_NAME = "gemini-3.1-pro-preview";

export const chatWithModel = async (history: ChatMessage[], message: string): Promise<string> => {
  try {
    const formattedHistory = history.map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`).join('\n\n');
    const prompt = `${formattedHistory}\n\nUser: ${message}\nAssistant:`;

    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction: "你是一个专业的小说家和编辑。帮助用户构思小说，包括世界观、人物设定、情节走向等。你的回答应该富有创意且有建设性。",
      }
    });

    return response.text || "";
  } catch (error) {
    console.error("Error in chatWithModel:", error);
    throw error;
  }
};

export const generateBasicOutline = async (history: ChatMessage[]): Promise<string> => {
  const formattedHistory = history.map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`).join('\n\n');
  const prompt = `基于以下我们关于小说的讨论记录，请为我生成一份完整的小说大纲。
大纲应包含：
1. 书名（暂定）
2. 核心设定（世界观、时代背景等）
3. 主要人物简介（性格、动机、背景）
4. 故事主线（起因、发展、高潮、结局）
5. 核心看点与多线叙事规划
6. 关键伏笔与高潮节奏安排（要求剧情跌宕起伏，每几章一个小高潮）

讨论记录：
${formattedHistory}

请直接输出大纲内容，排版清晰。`;

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: prompt,
  });

  return response.text || "";
};

export const generateDetailedOutlineBatch = async (
  basicOutline: string,
  totalChapters: number,
  startChapter: number,
  endChapter: number,
  previousBatchSummary: string
): Promise<ChapterOutline[]> => {
  const prompt = `基于以下小说基础大纲，请为我生成第 ${startChapter} 章到第 ${endChapter} 章的详细章节细纲（全书共 ${totalChapters} 章）。

基础大纲：
${basicOutline}

${previousBatchSummary ? `前置章节总结（请确保剧情连贯，伏笔回收）：\n${previousBatchSummary}\n` : ''}

【细纲要求】
1. 剧情必须跌宕起伏，避免平铺直叙。可以采用多线叙事。
2. 注意节奏把控，不要每章各自为战，这几章内应该包含铺垫、发展，并尝试组织一个小高潮。
3. 必须包含伏笔铺垫。
4. 每一章的细纲必须极其详细，能够直接指导正文生成。必须分点列出本章的写作重点。
5. 每个分点需要包含：描写内容、篇幅占比(%)、着重描写什么、使用什么手法/描写方式。

请严格按照要求的JSON格式输出。`;

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            chapterNumber: { type: Type.INTEGER, description: "章节序号" },
            title: { type: Type.STRING, description: "章节标题" },
            roleInArc: { type: Type.STRING, description: "本章在当前剧情弧中的作用（如：铺垫、发展、转折、小高潮、过渡等）" },
            foreshadowing: { type: Type.STRING, description: "本章埋下的伏笔或回收的伏笔" },
            points: {
              type: Type.ARRAY,
              description: "本章详细写作分点",
              items: {
                type: Type.OBJECT,
                properties: {
                  description: { type: Type.STRING, description: "具体描写内容（如：主角来到集市，发现神秘商人）" },
                  lengthPercentage: { type: Type.INTEGER, description: "篇幅占比，如 30 表示 30%" },
                  focus: { type: Type.STRING, description: "着重描写什么（如：环境的破败、人物的微表情）" },
                  technique: { type: Type.STRING, description: "使用什么手法（如：白描、侧面烘托、心理描写、动作描写）" }
                },
                required: ["description", "lengthPercentage", "focus", "technique"]
              }
            }
          },
          required: ["chapterNumber", "title", "roleInArc", "foreshadowing", "points"]
        }
      }
    }
  });

  try {
    const text = response.text || "[]";
    return JSON.parse(text) as ChapterOutline[];
  } catch (e) {
    console.error("Failed to parse detailed outline JSON", e);
    return [];
  }
};

export const summarizeOutlineBatch = async (outlines: ChapterOutline[]): Promise<string> => {
  const outlinesText = outlines.map(o => `第${o.chapterNumber}章 ${o.title}\n作用：${o.roleInArc}\n伏笔：${o.foreshadowing}\n内容：${o.points.map(p => p.description).join('；')}`).join('\n\n');
  const prompt = `请对以下刚刚生成的 ${outlines.length} 章小说细纲进行提炼总结。
提取出关键剧情进展、人物关系变化、已埋下的伏笔和当前所处的剧情节奏（是否刚经历高潮，接下来的走向预期）。
这将被用作后续章节细纲生成的上下文参考，以防大纲断层。

细纲内容：
${outlinesText}

总结：`;

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: prompt,
  });

  return response.text || "";
};

export const summarizeChapters = async (chaptersContent: string): Promise<string> => {
  const prompt = `请对以下小说章节内容进行提炼总结，提取出关键剧情进展、人物关系变化和重要伏笔。这将被用作后续章节生成的上下文参考。

章节内容：
${chaptersContent}

总结：`;

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: prompt,
  });

  return response.text || "";
};

export const generateChapterContent = async (
  detailedOutline: ChapterOutline[],
  chapterIndex: number,
  previousSummary: string,
  recentChapters: string
): Promise<string> => {
  const currentChapter = detailedOutline[chapterIndex];
  const upcomingChapters = detailedOutline.slice(chapterIndex + 1, chapterIndex + 4).map(c => `第${c.chapterNumber}章: ${c.title} (${c.roleInArc})`).join('\n');

  const pointsText = currentChapter.points.map((p, i) => 
    `${i + 1}. 描写内容：${p.description}\n   篇幅占比：约${p.lengthPercentage}%\n   着重描写：${p.focus}\n   写作手法：${p.technique}`
  ).join('\n\n');

  const prompt = `你是一个顶尖的网络小说作家。请根据以下极其详细的细纲指令，撰写小说第 ${currentChapter.chapterNumber} 章的正文。

【本章核心信息】
标题：${currentChapter.title}
剧情定位：${currentChapter.roleInArc}
伏笔安排：${currentChapter.foreshadowing}

【本章详细写作分点（请严格执行）】
${pointsText}

【前情提要（总结）】
${previousSummary || "无"}

【最近几章内容参考】
${recentChapters || "无"}

【后续剧情走向（请注意铺垫）】
${upcomingChapters || "无"}

写作要求：
1. 语言流畅，符合小说文风（根据大纲设定的题材调整文风）。
2. 严格按照【本章详细写作分点】的顺序、篇幅占比和手法要求进行撰写。
3. 对话自然，符合人物性格。
4. 不要超前写后续章节的内容，也不要遗漏本章关键点。
5. 字数充足，内容充实，细节丰富。
6. 直接输出正文内容，不需要包含标题，不需要任何额外的解释或开场白。`;

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: prompt,
  });

  return response.text || "";
};

export const generateFinalReview = async (fullNovelSummary: string): Promise<FinalReview | null> => {
  const prompt = `请对这部小说的整体剧情进行总结，并从多个维度对其进行评分（满分10分）。

小说整体剧情总结参考：
${fullNovelSummary}

请严格按照要求的JSON格式输出。`;

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING, description: "全文剧情的精炼总结" },
          scores: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                dimension: { type: Type.STRING, description: "评分维度，例如：文笔、剧情结构、人物塑造、创意设定、节奏把控等" },
                score: { type: Type.NUMBER, description: "分数，0-10" },
                reason: { type: Type.STRING, description: "评分理由" }
              },
              required: ["dimension", "score", "reason"]
            }
          }
        },
        required: ["summary", "scores"]
      }
    }
  });

  try {
    const text = response.text || "null";
    return JSON.parse(text) as FinalReview;
  } catch (e) {
    console.error("Failed to parse final review JSON", e);
    return null;
  }
};
