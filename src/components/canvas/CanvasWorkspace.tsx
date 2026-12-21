import { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { listAllTemplates } from '../../engine/templates';
import { useStudioStore } from '../../store/useStudioStore';
import { AiCopilotDrawer } from '../ai/AiCopilotDrawer';
import { LiveCanvas } from './LiveCanvas';
import { PropertyInspector } from './PropertyInspector';

export function CanvasWorkspace() {
  const {
    blueprint,
    userTemplates,
    selectedPageIndex,
    setSelectedPageIndex,
    addPageFromTemplate,
    removePageAt,
    movePage,
    togglePageHidden,
    rightDrawerMode,
    setRightDrawerMode,
    setActiveTab,
    setWizardStep,
  } = useStudioStore();

  const [addMenuOpen, setAddMenuOpen] = useState(false);

  if (!blueprint) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
        <div className="text-base font-bold text-slate-800">还没有可预览的看板</div>
        <p className="text-xs text-slate-500">请先前往「新建看板」拖入 Excel/CSV，或点击一键载入内置演示数据。</p>
        <button
          type="button"
          onClick={() => {
            setActiveTab('wizard');
            setWizardStep(1);
          }}
          className="rounded-xl bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
        >
          前往新建看板
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full overflow-hidden">
      {/* Main Canvas + Page Tabs */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="min-h-0 flex-1">
          <LiveCanvas />
        </div>

        {/* Bottom Page Strip */}
        <div className="flex h-12 shrink-0 items-center justify-between border-t border-slate-200 bg-white px-4">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {blueprint.pages.map((p, idx) => {
              const active = idx === selectedPageIndex;
              return (
                <div
                  key={p.id}
                  onClick={() => setSelectedPageIndex(idx)}
                  className={`group flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'border-blue-600 bg-blue-50 text-blue-800'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-white'
                  }`}
                >
                  <span className={p.hidden ? 'line-through opacity-60' : ''}>{p.displayName}</span>
                  {active && (
                    <span className="ml-1 flex items-center gap-0.5 text-slate-400">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          movePage(idx, -1);
                        }}
                        className="hover:text-slate-700"
                        title="左移"
                      >
                        <ChevronLeft className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          movePage(idx, 1);
                        }}
                        className="hover:text-slate-700"
                        title="右移"
                      >
                        <ChevronRight className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePageHidden(idx);
                        }}
                        className="hover:text-slate-700"
                        title={p.hidden ? '取消隐藏' : '设为隐藏页'}
                      >
                        {p.hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                      </button>
                      {blueprint.pages.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removePageAt(idx);
                          }}
                          className="hover:text-rose-600"
                          title="删除页面"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  )}
                </div>
              );
            })}

            <div className="relative">
              <button
                type="button"
                onClick={() => setAddMenuOpen(!addMenuOpen)}
                className="flex items-center gap-1 rounded-lg border border-dashed border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:border-blue-400 hover:text-blue-700"
              >
                <Plus className="h-3.5 w-3.5" /> 加一页
              </button>
              {addMenuOpen && (
                <div className="absolute bottom-10 left-0 z-30 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                  {listAllTemplates(userTemplates).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        addPageFromTemplate(t.id);
                        setAddMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                    >
                      <span className="truncate">{t.displayName}</span>
                      <span className="text-[10px] text-slate-400">{t.source === 'builtin' ? '内置' : '个人'}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveTab('wizard');
              setWizardStep(5);
            }}
            className="flex shrink-0 items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
          >
            <Download className="h-3.5 w-3.5" />
            去导出 .pbip
          </button>
        </div>
      </div>

      {/* Collapsible Right Drawer */}
      {rightDrawerMode && (
        <aside className="flex w-76 shrink-0 flex-col border-l border-slate-200 bg-white">
          <div className="flex border-b border-slate-200">
            <button
              type="button"
              onClick={() => setRightDrawerMode('inspector')}
              className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs font-semibold transition ${
                rightDrawerMode === 'inspector'
                  ? 'border-b-2 border-blue-700 text-blue-700'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              属性微调
            </button>
            <button
              type="button"
              onClick={() => setRightDrawerMode('ai')}
              className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs font-semibold transition ${
                rightDrawerMode === 'ai'
                  ? 'border-b-2 border-indigo-600 text-indigo-700'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              AI 副驾驶
            </button>
          </div>
          <div className="min-h-0 flex-1">
            {rightDrawerMode === 'inspector' ? <PropertyInspector /> : <AiCopilotDrawer />}
          </div>
        </aside>
      )}
    </div>
  );
}
