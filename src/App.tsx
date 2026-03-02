import React, { useState, useRef, useEffect } from 'react';
import { Send, Loader2, BookOpen, List, FileText, CheckCircle, Download } from 'lucide-react';
import Markdown from 'react-markdown';
import { AppStage, ChatMessage, ChapterOutline, ChapterContent, FinalReview } from './types';
import { chatWithModel, generateBasicOutline, generateDetailedOutlineBatch, summarizeOutlineBatch, generateChapterContent, summarizeChapters, generateFinalReview } from './services/geminiService';

export default function App() {
  const [stage, setStage] = useState<AppStage>('brainstorming');
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [isChatting, setIsChatting] = useState(false);
  
  const [basicOutline, setBasicOutline] = useState('');
  const [isGeneratingOutline, setIsGeneratingOutline] = useState(false);
  
  const [chapterCount, setChapterCount] = useState(10);
  const [detailedOutline, setDetailedOutline] = useState<ChapterOutline[]>([]);
  const [isGeneratingDetailed, setIsGeneratingDetailed] = useState(false);
  const [detailedOutlineProgress, setDetailedOutlineProgress] = useState('');
  
  const [generatedChapters, setGeneratedChapters] = useState<ChapterContent[]>([]);
  const [currentGeneratingChapter, setCurrentGeneratingChapter] = useState(-1);
  const [isGeneratingNovel, setIsGeneratingNovel] = useState(false);
  const [summaries, setSummaries] = useState<string[]>([]);
  
  const [finalReview, setFinalReview] = useState<FinalReview | null>(null);
  const [isGeneratingReview, setIsGeneratingReview] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatHistory]);

  const handleSendMessage = async () => {
    if (!chatInput.trim()) return;
    
    const newUserMsg: ChatMessage = { role: 'user', text: chatInput };
    setChatHistory(prev => [...prev, newUserMsg]);
    setChatInput('');
    setIsChatting(true);

    try {
      const responseText = await chatWithModel(chatHistory, chatInput);
      setChatHistory(prev => [...prev, { role: 'model', text: responseText }]);
    } catch (error) {
      console.error("Chat error:", error);
      setChatHistory(prev => [...prev, { role: 'model', text: "抱歉，生成回复时发生错误，请重试。" }]);
    } finally {
      setIsChatting(false);
    }
  };

  const handleGenerateBasicOutline = async () => {
    setIsGeneratingOutline(true);
    setStage('outline');
    try {
      const outline = await generateBasicOutline(chatHistory);
      setBasicOutline(outline);
    } catch (error) {
      console.error("Outline error:", error);
      setBasicOutline("生成大纲失败，请返回重试或检查网络。");
    } finally {
      setIsGeneratingOutline(false);
    }
  };

  const handleGenerateDetailedOutline = async () => {
    setIsGeneratingDetailed(true);
    setStage('detailed_outline');
    setDetailedOutline([]);
    setDetailedOutlineProgress('');
    
    let allOutlines: ChapterOutline[] = [];
    let previousBatchSummary = "";
    const batchSize = 10;
    
    try {
      for (let i = 1; i <= chapterCount; i += batchSize) {
        const startChapter = i;
        const endChapter = Math.min(i + batchSize - 1, chapterCount);
        
        setDetailedOutlineProgress(`正在生成第 ${startChapter} - ${endChapter} 章细纲...`);
        
        const batchOutlines = await generateDetailedOutlineBatch(
          basicOutline,
          chapterCount,
          startChapter,
          endChapter,
          previousBatchSummary
        );
        
        allOutlines = [...allOutlines, ...batchOutlines];
        setDetailedOutline(allOutlines);
        
        if (endChapter < chapterCount) {
          setDetailedOutlineProgress(`正在总结第 ${startChapter} - ${endChapter} 章剧情，准备生成后续细纲...`);
          previousBatchSummary = await summarizeOutlineBatch(batchOutlines);
        }
      }
      setDetailedOutlineProgress('');
    } catch (error) {
      console.error("Detailed outline error:", error);
      alert("生成细纲失败，请重试。");
    } finally {
      setIsGeneratingDetailed(false);
    }
  };

  const handleStartGeneration = async () => {
    setStage('generating');
    setIsGeneratingNovel(true);
    setGeneratedChapters([]);
    setSummaries([]);
    
    let currentSummaries: string[] = [];
    let currentChapters: ChapterContent[] = [];

    for (let i = 0; i < detailedOutline.length; i++) {
      setCurrentGeneratingChapter(i);
      
      try {
        // Prepare context
        const previousSummary = currentSummaries.length > 0 ? currentSummaries[currentSummaries.length - 1] : "";
        const recentChaptersText = currentChapters.slice(-3).map(c => `第${c.chapterNumber}章: ${c.content.substring(0, 500)}...`).join('\n\n');
        
        const content = await generateChapterContent(detailedOutline, i, previousSummary, recentChaptersText);
        
        const newChapter: ChapterContent = {
          chapterNumber: detailedOutline[i].chapterNumber,
          title: detailedOutline[i].title,
          content: content
        };
        
        currentChapters = [...currentChapters, newChapter];
        setGeneratedChapters(currentChapters);

        // Summarize every 10 chapters
        if ((i + 1) % 10 === 0 && i !== detailedOutline.length - 1) {
          const chaptersToSummarize = currentChapters.slice(i - 9, i + 1).map(c => `第${c.chapterNumber}章: ${c.content}`).join('\n\n');
          const summary = await summarizeChapters(chaptersToSummarize);
          currentSummaries = [...currentSummaries, summary];
          setSummaries(currentSummaries);
        }
        
      } catch (error) {
        console.error(`Error generating chapter ${i + 1}:`, error);
        alert(`生成第 ${i + 1} 章时发生错误，已停止生成。`);
        setIsGeneratingNovel(false);
        return;
      }
    }

    setCurrentGeneratingChapter(-1);
    setIsGeneratingNovel(false);
    
    // Generate final review
    setStage('finished');
    setIsGeneratingReview(true);
    try {
      // Create a full summary of summaries or just use the last one + recent chapters
      const fullSummaryPrompt = currentSummaries.join('\n') + '\n' + currentChapters.slice(-10).map(c => `第${c.chapterNumber}章: ${c.content.substring(0, 200)}`).join('\n');
      const review = await generateFinalReview(fullSummaryPrompt);
      setFinalReview(review);
    } catch (error) {
      console.error("Final review error:", error);
    } finally {
      setIsGeneratingReview(false);
    }
  };

  const downloadNovel = () => {
    const text = generatedChapters.map(c => `第${c.chapterNumber}章 ${c.title}\n\n${c.content}`).join('\n\n\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'novel.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderSidebar = () => {
    const steps = [
      { id: 'brainstorming', icon: BookOpen, label: '构思与设定' },
      { id: 'outline', icon: FileText, label: '基础大纲' },
      { id: 'detailed_outline', icon: List, label: '章节细纲' },
      { id: 'generating', icon: Loader2, label: '正文生成' },
      { id: 'finished', icon: CheckCircle, label: '完成与评价' },
    ];

    return (
      <div className="w-64 bg-zinc-900 border-r border-zinc-800 p-6 flex flex-col h-full">
        <h1 className="text-xl font-bold text-zinc-100 mb-8 tracking-tight">AI 自动小说机</h1>
        <div className="space-y-2 flex-1">
          {steps.map((step, index) => {
            const Icon = step.icon;
            const isActive = stage === step.id;
            const isPast = steps.findIndex(s => s.id === stage) > index;
            
            return (
              <div 
                key={step.id}
                className={`flex items-center space-x-3 p-3 rounded-xl transition-colors ${
                  isActive ? 'bg-indigo-500/10 text-indigo-400' : 
                  isPast ? 'text-zinc-400' : 'text-zinc-600'
                }`}
              >
                <Icon className={`w-5 h-5 ${isActive && step.id === 'generating' ? 'animate-spin' : ''}`} />
                <span className="font-medium text-sm">{step.label}</span>
              </div>
            );
          })}
        </div>
        
        <div className="mt-auto pt-6 border-t border-zinc-800">
          <p className="text-xs text-zinc-500 leading-relaxed">
            基于 Gemini 3.1 Pro 模型。<br/>
            自动分章生成，上下文记忆，多维度评分。
          </p>
        </div>
      </div>
    );
  };

  const renderBrainstorming = () => (
    <div className="flex flex-col h-full max-w-4xl mx-auto w-full">
      <div className="mb-8">
        <h2 className="text-2xl font-semibold text-zinc-100">构思与设定</h2>
        <p className="text-zinc-400 mt-2">与 AI 讨论你的小说想法，包括世界观、人物设定、情节走向等。讨论越充分，生成的大纲越符合预期。</p>
      </div>
      
      <div className="flex-1 bg-zinc-900/50 border border-zinc-800 rounded-2xl p-4 overflow-y-auto mb-4 flex flex-col space-y-4">
        {chatHistory.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-zinc-500 flex-col space-y-4">
            <BookOpen className="w-12 h-12 opacity-20" />
            <p>你好！我是你的专属小说编辑。你想写一个什么样的故事？</p>
          </div>
        ) : (
          chatHistory.map((msg, i) => (
            <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] rounded-2xl p-4 ${
                msg.role === 'user' ? 'bg-indigo-600 text-white' : 'bg-zinc-800 text-zinc-200'
              }`}>
                <div className="markdown-body text-sm leading-relaxed">
                  <Markdown>{msg.text}</Markdown>
                </div>
              </div>
            </div>
          ))
        )}
        {isChatting && (
          <div className="flex justify-start">
            <div className="bg-zinc-800 text-zinc-400 rounded-2xl p-4 flex items-center space-x-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span className="text-sm">AI 正在思考...</span>
            </div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      <div className="flex space-x-3 mb-6">
        <input
          type="text"
          value={chatInput}
          onChange={e => setChatInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleSendMessage()}
          placeholder="输入你的想法，例如：我想写一本赛博朋克背景的修仙小说..."
          className="flex-1 bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-3 text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all"
          disabled={isChatting}
        />
        <button
          onClick={handleSendMessage}
          disabled={isChatting || !chatInput.trim()}
          className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white px-6 rounded-xl flex items-center justify-center transition-colors"
        >
          <Send className="w-5 h-5" />
        </button>
      </div>

      <div className="flex justify-end pt-4 border-t border-zinc-800">
        <button
          onClick={handleGenerateBasicOutline}
          disabled={chatHistory.length === 0 || isChatting}
          className="bg-zinc-100 hover:bg-white text-zinc-900 font-medium px-6 py-3 rounded-xl transition-colors disabled:opacity-50 flex items-center space-x-2"
        >
          <span>生成基础大纲</span>
          <FileText className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  const renderOutline = () => (
    <div className="flex flex-col h-full max-w-4xl mx-auto w-full">
      <div className="mb-8">
        <h2 className="text-2xl font-semibold text-zinc-100">基础大纲</h2>
        <p className="text-zinc-400 mt-2">这是基于我们的讨论生成的初步大纲。你可以直接在下方修改它，确认无误后生成章节细纲。</p>
      </div>

      {isGeneratingOutline ? (
        <div className="flex-1 flex flex-col items-center justify-center text-zinc-400 space-y-4">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
          <p>正在生成基础大纲，请稍候...</p>
        </div>
      ) : (
        <>
          <textarea
            value={basicOutline}
            onChange={e => setBasicOutline(e.target.value)}
            className="flex-1 bg-zinc-900/50 border border-zinc-800 rounded-2xl p-6 text-zinc-200 font-sans text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/50 resize-none mb-6"
            placeholder="大纲内容..."
          />
          
          <div className="flex items-center justify-between pt-4 border-t border-zinc-800">
            <div className="flex items-center space-x-4">
              <label className="text-zinc-400 text-sm">预计章节数：</label>
              <input 
                type="number" 
                value={chapterCount}
                onChange={e => setChapterCount(parseInt(e.target.value) || 10)}
                min="1"
                max="100"
                className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-zinc-100 w-24 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div className="flex space-x-4">
              <button
                onClick={() => setStage('brainstorming')}
                className="px-6 py-3 rounded-xl text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
              >
                返回修改
              </button>
              <button
                onClick={handleGenerateDetailedOutline}
                className="bg-zinc-100 hover:bg-white text-zinc-900 font-medium px-6 py-3 rounded-xl transition-colors flex items-center space-x-2"
              >
                <span>生成章节细纲</span>
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );

  const renderDetailedOutline = () => (
    <div className="flex flex-col h-full max-w-4xl mx-auto w-full">
      <div className="mb-8">
        <h2 className="text-2xl font-semibold text-zinc-100">章节细纲</h2>
        <p className="text-zinc-400 mt-2">这是为你规划的每一章的核心剧情。确认无误后，我们将开始逐章生成正文。</p>
      </div>

      {isGeneratingDetailed && detailedOutline.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-zinc-400 space-y-4">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
          <p>{detailedOutlineProgress || `正在规划 ${chapterCount} 章的详细剧情，这可能需要一点时间...`}</p>
        </div>
      ) : (
        <>
          {isGeneratingDetailed && (
            <div className="mb-4 p-3 bg-indigo-500/10 border border-indigo-500/20 rounded-xl flex items-center space-x-3 text-indigo-400 text-sm">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{detailedOutlineProgress}</span>
            </div>
          )}
          <div className="flex-1 overflow-y-auto space-y-4 mb-6 pr-2">
            {detailedOutline.map((chapter, index) => (
              <div key={index} className="bg-zinc-900/50 border border-zinc-800 rounded-2xl p-5">
                <div className="flex items-center space-x-3 mb-3">
                  <span className="bg-indigo-500/20 text-indigo-400 text-xs font-bold px-2 py-1 rounded-md whitespace-nowrap">
                    第 {chapter.chapterNumber} 章
                  </span>
                  <input
                    type="text"
                    value={chapter.title}
                    onChange={e => {
                      const newOutline = [...detailedOutline];
                      newOutline[index].title = e.target.value;
                      setDetailedOutline(newOutline);
                    }}
                    className="bg-transparent border-none text-zinc-100 font-medium focus:outline-none focus:ring-1 focus:ring-indigo-500/50 rounded px-1 flex-1"
                  />
                </div>
                
                <div className="grid grid-cols-2 gap-4 mb-4">
                  <div>
                    <label className="text-xs text-zinc-500 mb-1 block">剧情定位</label>
                    <input
                      type="text"
                      value={chapter.roleInArc}
                      onChange={e => {
                        const newOutline = [...detailedOutline];
                        newOutline[index].roleInArc = e.target.value;
                        setDetailedOutline(newOutline);
                      }}
                      className="w-full bg-zinc-950/50 border border-zinc-800/50 rounded-lg p-2 text-zinc-300 text-sm focus:outline-none focus:border-indigo-500/50"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-500 mb-1 block">伏笔安排</label>
                    <input
                      type="text"
                      value={chapter.foreshadowing}
                      onChange={e => {
                        const newOutline = [...detailedOutline];
                        newOutline[index].foreshadowing = e.target.value;
                        setDetailedOutline(newOutline);
                      }}
                      className="w-full bg-zinc-950/50 border border-zinc-800/50 rounded-lg p-2 text-zinc-300 text-sm focus:outline-none focus:border-indigo-500/50"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <label className="text-xs text-zinc-500 block">详细写作分点</label>
                  {chapter.points.map((point, pIndex) => (
                    <div key={pIndex} className="bg-zinc-950/50 border border-zinc-800/50 rounded-xl p-3 text-sm flex flex-col space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-indigo-400 font-medium text-xs">分点 {pIndex + 1} (约 {point.lengthPercentage}%)</span>
                      </div>
                      <textarea
                        value={point.description}
                        onChange={e => {
                          const newOutline = [...detailedOutline];
                          newOutline[index].points[pIndex].description = e.target.value;
                          setDetailedOutline(newOutline);
                        }}
                        placeholder="描写内容..."
                        className="w-full bg-transparent border-none text-zinc-300 focus:outline-none resize-y min-h-[40px]"
                      />
                      <div className="grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-zinc-800/50">
                        <input
                          type="text"
                          value={point.focus}
                          onChange={e => {
                            const newOutline = [...detailedOutline];
                            newOutline[index].points[pIndex].focus = e.target.value;
                            setDetailedOutline(newOutline);
                          }}
                          placeholder="着重描写..."
                          className="bg-transparent border-none text-zinc-400 text-xs focus:outline-none"
                        />
                        <input
                          type="text"
                          value={point.technique}
                          onChange={e => {
                            const newOutline = [...detailedOutline];
                            newOutline[index].points[pIndex].technique = e.target.value;
                            setDetailedOutline(newOutline);
                          }}
                          placeholder="写作手法..."
                          className="bg-transparent border-none text-zinc-400 text-xs focus:outline-none"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end space-x-4 pt-4 border-t border-zinc-800">
            <button
              onClick={() => setStage('outline')}
              className="px-6 py-3 rounded-xl text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
            >
              返回基础大纲
            </button>
            <button
              onClick={handleStartGeneration}
              className="bg-indigo-600 hover:bg-indigo-500 text-white font-medium px-6 py-3 rounded-xl transition-colors flex items-center space-x-2"
            >
              <span>开始生成正文</span>
              <Loader2 className="w-4 h-4" />
            </button>
          </div>
        </>
      )}
    </div>
  );

  const renderGenerating = () => {
    const progress = detailedOutline.length > 0 ? (generatedChapters.length / detailedOutline.length) * 100 : 0;
    
    return (
      <div className="flex flex-col h-full max-w-4xl mx-auto w-full">
        <div className="mb-8">
          <h2 className="text-2xl font-semibold text-zinc-100">正文生成中</h2>
          <p className="text-zinc-400 mt-2">AI 正在根据细纲逐章撰写小说，每 10 章会自动进行一次剧情总结以保持上下文连贯。</p>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 mb-6">
          <div className="flex justify-between text-sm mb-2">
            <span className="text-zinc-400">
              进度: {generatedChapters.length} / {detailedOutline.length} 章
            </span>
            <span className="text-indigo-400 font-medium">{Math.round(progress)}%</span>
          </div>
          <div className="w-full bg-zinc-950 rounded-full h-2 overflow-hidden">
            <div 
              className="bg-indigo-500 h-2 rounded-full transition-all duration-500 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>
          
          {currentGeneratingChapter !== -1 && (
            <div className="mt-4 flex items-center space-x-3 text-sm text-zinc-300">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
              <span>正在撰写：第 {detailedOutline[currentGeneratingChapter]?.chapterNumber} 章 - {detailedOutline[currentGeneratingChapter]?.title}</span>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto space-y-6 pr-2">
          {generatedChapters.map((chapter, index) => (
            <div key={index} className="bg-zinc-900/30 border border-zinc-800/50 rounded-2xl p-6">
              <h3 className="text-lg font-medium text-zinc-100 mb-4">第 {chapter.chapterNumber} 章 {chapter.title}</h3>
              <div className="text-zinc-300 text-sm leading-loose whitespace-pre-wrap font-serif">
                {chapter.content}
              </div>
            </div>
          ))}
          {currentGeneratingChapter !== -1 && (
            <div className="bg-zinc-900/10 border border-zinc-800/30 border-dashed rounded-2xl p-6 flex items-center justify-center min-h-[200px]">
              <div className="flex flex-col items-center space-y-3 text-zinc-500">
                <Loader2 className="w-6 h-6 animate-spin" />
                <span className="text-sm">笔耕不辍中...</span>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderFinished = () => (
    <div className="flex flex-col h-full max-w-4xl mx-auto w-full">
      <div className="mb-8 flex justify-between items-end">
        <div>
          <h2 className="text-2xl font-semibold text-emerald-400 flex items-center space-x-2">
            <CheckCircle className="w-6 h-6" />
            <span>全书完稿</span>
          </h2>
          <p className="text-zinc-400 mt-2">小说已全部生成完毕！以下是对全书的总结与多维度评价。</p>
        </div>
        <button
          onClick={downloadNovel}
          className="bg-zinc-100 hover:bg-white text-zinc-900 font-medium px-6 py-3 rounded-xl transition-colors flex items-center space-x-2"
        >
          <Download className="w-4 h-4" />
          <span>下载 TXT</span>
        </button>
      </div>

      {isGeneratingReview ? (
        <div className="flex-1 flex flex-col items-center justify-center text-zinc-400 space-y-4">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
          <p>正在通读全书并生成最终评价...</p>
        </div>
      ) : finalReview ? (
        <div className="flex-1 overflow-y-auto space-y-6 pr-2 pb-8">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
            <h3 className="text-lg font-medium text-zinc-100 mb-4">全书剧情总结</h3>
            <div className="text-zinc-300 text-sm leading-relaxed">
              {finalReview.summary}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {finalReview.scores.map((score, index) => (
              <div key={index} className="bg-zinc-900/50 border border-zinc-800 rounded-2xl p-5 flex flex-col">
                <div className="flex justify-between items-center mb-3">
                  <span className="font-medium text-zinc-200">{score.dimension}</span>
                  <div className="flex items-baseline space-x-1">
                    <span className="text-2xl font-bold text-indigo-400">{score.score}</span>
                    <span className="text-xs text-zinc-500">/10</span>
                  </div>
                </div>
                <div className="w-full bg-zinc-950 rounded-full h-1.5 mb-3">
                  <div 
                    className="bg-indigo-500 h-1.5 rounded-full"
                    style={{ width: `${(score.score / 10) * 100}%` }}
                  />
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed flex-1">
                  {score.reason}
                </p>
              </div>
            ))}
          </div>
          
          <div className="mt-8 pt-8 border-t border-zinc-800 text-center">
            <p className="text-zinc-500 text-sm mb-4">共生成 {generatedChapters.length} 章，约 {generatedChapters.reduce((acc, cur) => acc + cur.content.length, 0).toLocaleString()} 字。</p>
            <button
              onClick={() => {
                setStage('brainstorming');
                setChatHistory([]);
                setBasicOutline('');
                setDetailedOutline([]);
                setGeneratedChapters([]);
                setFinalReview(null);
              }}
              className="text-indigo-400 hover:text-indigo-300 text-sm transition-colors"
            >
              开始创作下一本小说 &rarr;
            </button>
          </div>
        </div>
      ) : (
        <div className="text-red-400">生成评价失败。</div>
      )}
    </div>
  );

  return (
    <div className="flex h-screen bg-zinc-950 text-zinc-100 font-sans overflow-hidden">
      {renderSidebar()}
      <main className="flex-1 p-8 overflow-hidden flex flex-col">
        {stage === 'brainstorming' && renderBrainstorming()}
        {stage === 'outline' && renderOutline()}
        {stage === 'detailed_outline' && renderDetailedOutline()}
        {stage === 'generating' && renderGenerating()}
        {stage === 'finished' && renderFinished()}
      </main>
    </div>
  );
}
