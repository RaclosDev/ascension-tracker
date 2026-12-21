import { formatNumber } from '../../utils/formatNumber';
import { ChefComposer } from './ChefComposer';
import { MacroLine } from '../nutrition/MacroLine';
import { SkeletonText } from '../ui/skeleton';
import { ChefHat, User, Utensils, Check, Plus } from 'lucide-react';
import {
  useAiNutritionChef,
  ChatMessage,
  MealOption,
  SuggestedFood,
} from '../../hooks/utilities/useAiNutritionChef';
import { renderInlineMarkdown } from '../../utils/inlineMarkdown';

export default function AiNutritionChef() {
  const {
    summary,
    loadingSummary,
    chatMessages,
    userInput,
    setUserInput,
    sending,
    selectedImage,
    setSelectedImage,
    fileInputRef,
    applyingOptionKey,
    appliedOptionKeys,
    activeOptionIndices,
    setActiveOptionIndices,
    chatBottomRef,
    isListening,
    toggleListening,
    stopListening,
    handleImageChange,
    handleSendMessage,
    handleQuickPrompt,
    handleApplyOption,
  } = useAiNutritionChef();

  // Whole grams: «117,5 g» reads as a measurement nobody can hit with a kitchen scale.
  const left = summary?.remaining;
  const remaining = [
    { label: 'Kcal', value: left?.kcal, unit: '' },
    { label: 'Proteína', value: left?.protein, unit: ' g' },
    { label: 'Hidratos', value: left?.carbs, unit: ' g' },
    { label: 'Grasa', value: left?.fat, unit: ' g' },
  ];

  const renderMarkdown = (text: string) => {
    if (!text) return null;
    return text.split('\n').map((line: string, idx: number) => {
      const trimmed = line.trim();
      if (!trimmed) return <div key={idx} style={{ height: '0.4rem' }} />;

      if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
        const bulletText = renderInlineMarkdown(trimmed.replace(/^[-*]\s+/, ''));
        return (
          <div
            key={idx}
            style={{
              display: 'flex',
              gap: '0.45rem',
              marginLeft: '0.6rem',
              marginBottom: '0.25rem',
              alignItems: 'flex-start',
            }}
          >
            <span style={{ color: 'var(--accent-primary, #0b5f74)', fontWeight: 700 }}>•</span>
            <span>{bulletText}</span>
          </div>
        );
      }

      return (
        <p key={idx} style={{ margin: '0 0 0.45rem 0', lineHeight: 1.5 }}>
          {renderInlineMarkdown(line)}
        </p>
      );
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      <div
        style={{
          background: 'rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '12px',
          padding: '0.75rem 0.85rem',
        }}
      >
        <div className="flex justify-between items-center mb-2">
          <span
            style={{
              fontSize: '0.68rem',
              fontWeight: 700,
              color: '#D1D5DB',
            }}
          >
            Tus macros restantes de hoy
          </span>
          {loadingSummary && (
            <span className="text-[11px] text-gray-400">Actualizando diario…</span>
          )}
        </div>
        <div className="grid grid-cols-4 gap-2 text-center">
          {remaining.map(({ label, value, unit }) => (
            <div key={label} className="bg-white/5 p-2 rounded-lg border border-white/5">
              <div className="text-base sm:text-lg font-black text-white tabular-nums whitespace-nowrap">
                {value !== undefined ? (
                  `${formatNumber(value)}${unit}`
                ) : loadingSummary ? (
                  <SkeletonText>123 g</SkeletonText>
                ) : (
                  '—'
                )}
              </div>
              <div className="text-[11px] text-gray-400 font-semibold">{label}</div>
            </div>
          ))}
        </div>
      </div>

      {chatMessages.length === 0 ? (
        <div
          className="text-center"
          style={{
            background: 'rgba(255, 255, 255, 0.02)',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            borderRadius: '14px',
            padding: '1.25rem 1rem',
          }}
        >
          <div className="w-10 h-10 rounded-full bg-[var(--accent-glow,#0b5f741A)] border border-[var(--accent-primary,#0b5f74)]/30 flex items-center justify-center mx-auto mb-2 text-[var(--accent-primary,#0b5f74)]">
            <ChefHat size={20} />
          </div>
          <div className="text-sm font-semibold text-white mb-1">Chef nutricional</div>
          <p className="text-xs text-[var(--text-secondary)] mb-4 max-w-xs mx-auto">
            Pídeme que diseñe un plato o sugerencias adaptadas a tus macros restantes de hoy.
          </p>
          <div className="flex flex-col sm:flex-row gap-2 justify-center items-center">
            <button
              type="button"
              className="btn btn-secondary btn-sm min-h-11 rounded-xl text-xs py-1.5 px-3 text-gray-300 hover:text-white border border-white/10"
              onClick={() =>
                handleQuickPrompt(
                  'Diseña varias opciones de cena equilibradas para mis macros restantes.',
                )
              }
            >
              Diseñar cena para mis macros
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm min-h-11 rounded-xl text-xs py-1.5 px-3 text-gray-300 hover:text-white border border-white/10"
              onClick={() => handleQuickPrompt('Sugiéreme snacks o meriendas altas en proteína.')}
            >
              Snacks altos en proteína
            </button>
          </div>
        </div>
      ) : (
        <div className="chat-history-scroll max-h-[500px] overflow-y-auto space-y-4 pr-1">
          {chatMessages.map((msg: ChatMessage) => {
            const isUser = msg.role === 'user';
            const hasOptions = Array.isArray(msg.mealOptions) && (msg.mealOptions?.length || 0) > 0;
            const currentOptionIndex = activeOptionIndices[msg.id] || 0;
            const activeOption = hasOptions
              ? (msg.mealOptions || [])[currentOptionIndex] || (msg.mealOptions || [])[0]
              : null;
            const activeOptionKey = activeOption
              ? `${msg.id}-${activeOption.id || currentOptionIndex}`
              : null;
            const isOptionApplied = activeOptionKey
              ? appliedOptionKeys.has(activeOptionKey)
              : false;

            return (
              <div key={msg.id} className={`chat-msg-row ${isUser ? 'user-row' : ''}`}>
                <div className="chat-avatar">
                  {isUser ? (
                    <User size={18} />
                  ) : (
                    <ChefHat size={18} color="var(--accent-primary, #0b5f74)" />
                  )}
                </div>
                <div className={`chat-bubble ${isUser ? 'user-bubble' : 'ai-bubble'}`}>
                  {renderMarkdown(msg.text)}

                  {hasOptions && (
                    <div style={{ marginTop: '1rem' }}>
                      {(msg.mealOptions?.length || 0) > 1 && (
                        <div className="options-tabs-bar">
                          {(msg.mealOptions || []).map((opt: MealOption, optIdx: number) => {
                            const optKey = `${msg.id}-${opt.id || optIdx}`;
                            const isApplied = appliedOptionKeys.has(optKey);
                            const isActive = currentOptionIndex === optIdx;
                            return (
                              <button
                                key={optIdx}
                                type="button"
                                className={`opt-tab-btn ${isActive ? 'active' : ''}`}
                                onClick={() =>
                                  setActiveOptionIndices((prev) => ({
                                    ...prev,
                                    [msg.id]: optIdx,
                                  }))
                                }
                              >
                                <span>{opt.title || `Opción ${optIdx + 1}`}</span>
                                {isApplied && (
                                  <span
                                    style={{ color: 'var(--color-success)', fontSize: '0.75rem' }}
                                  >
                                    ✓
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {activeOption && (
                        <div className="suggested-meal-box">
                          <div>
                            <div className="meal-box-header">
                              <span>
                                <Utensils
                                  size={14}
                                  className="inline mr-1 text-[var(--accent-primary-light)]"
                                />
                                {activeOption.title ||
                                  `Propuesta (${activeOption.mealName || 'Cena'})`}
                              </span>
                              <span
                                style={{
                                  fontSize: '0.8rem',
                                  color: 'var(--text-secondary)',
                                  fontWeight: 500,
                                }}
                              >
                                {activeOption.suggestedFoods?.length || 0} alimentos
                              </span>
                            </div>
                            {activeOption.description && (
                              <div className="meal-box-desc">{activeOption.description}</div>
                            )}
                          </div>

                          {/* Foods breakdown */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                            {(activeOption.suggestedFoods || []).map(
                              (food: SuggestedFood, idx: number) => (
                                <div key={idx} className="meal-food-item">
                                  <div className="food-info-header">
                                    <span className="food-name">{food.product}</span>
                                    <span className="food-quantity-badge">
                                      {formatNumber(food.quantity || 0)} g
                                    </span>
                                  </div>
                                  <MacroLine
                                    kcal={food.kcal ?? 0}
                                    protein={food.protein ?? 0}
                                    carbs={food.carbs ?? 0}
                                    fat={food.fat ?? 0}
                                  />
                                </div>
                              ),
                            )}
                          </div>

                          {activeOption.totalMacros && (
                            <div
                              style={{
                                padding: '0.75rem',
                                background: 'var(--bg-glass-strong)',
                                borderRadius: '10px',
                                border: '1px solid var(--border-subtle)',
                                marginTop: '0.75rem',
                              }}
                            >
                              <div
                                style={{
                                  fontSize: '0.8rem',
                                  fontWeight: 600,
                                  color: 'var(--text-primary)',
                                  marginBottom: '0.4rem',
                                }}
                              >
                                Resumen de la opción
                              </div>
                              <MacroLine
                                kcal={activeOption.totalMacros.kcal ?? 0}
                                protein={activeOption.totalMacros.protein ?? 0}
                                carbs={activeOption.totalMacros.carbs ?? 0}
                                fat={activeOption.totalMacros.fat ?? 0}
                              />
                            </div>
                          )}

                          <div className="add-option-btn-container">
                            <button
                              type="button"
                              className="btn btn-secondary"
                              disabled={isOptionApplied || applyingOptionKey === activeOptionKey}
                              onClick={() =>
                                handleApplyOption(activeOption, activeOptionKey as string)
                              }
                              style={{
                                width: '100%',
                                marginTop: '1rem',
                                background: isOptionApplied
                                  ? 'var(--bg-glass-strong)'
                                  : 'var(--bg-primary)',
                                border: '1px solid var(--border-subtle)',
                                color: isOptionApplied
                                  ? 'var(--color-success)'
                                  : 'var(--text-primary)',
                                cursor: isOptionApplied ? 'default' : 'pointer',
                              }}
                            >
                              {isOptionApplied ? (
                                <>
                                  <Check size={14} className="inline mr-1" />
                                  Añadido a tu diario
                                </>
                              ) : applyingOptionKey === activeOptionKey ? (
                                <>Añadiendo…</>
                              ) : (
                                <>
                                  <Plus size={14} className="inline mr-1" />
                                  Añadir opción al diario
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {/* Quick prompts while only the welcome message is shown */}
          {chatMessages.length === 1 && !sending && (
            <div className="flex flex-col gap-2 ml-8 mt-2">
              <button
                type="button"
                className="btn btn-secondary btn-sm min-h-11 rounded-xl text-xs py-1.5 px-3 w-fit text-left text-gray-300 hover:text-white"
                onClick={() =>
                  handleQuickPrompt(
                    'Diseña varias opciones de cena equilibradas para mis macros restantes.',
                  )
                }
              >
                Diseñar cena para mis macros
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm min-h-11 rounded-xl text-xs py-1.5 px-3 w-fit text-left text-gray-300 hover:text-white"
                onClick={() => handleQuickPrompt('Sugiéreme snacks o meriendas altas en proteína.')}
              >
                Snacks altos en proteína
              </button>
            </div>
          )}

          {sending && (
            <div className="chat-msg-row">
              <div className="chat-avatar">
                <ChefHat size={18} color="var(--accent-primary, #0b5f74)" />
              </div>
              <div className="chat-bubble ai-bubble flex items-center gap-2 text-gray-400 text-xs">
                <span className="spinner w-4 h-4 border-2" />
                <span>Analizando macros y generando opciones estratégicas…</span>
              </div>
            </div>
          )}

          <div ref={chatBottomRef} />
        </div>
      )}

      <ChefComposer
        isListening={isListening}
        stopListening={stopListening}
        selectedImage={selectedImage}
        setSelectedImage={setSelectedImage}
        handleSendMessage={handleSendMessage}
        fileInputRef={fileInputRef}
        handleImageChange={handleImageChange}
        toggleListening={toggleListening}
        userInput={userInput}
        setUserInput={setUserInput}
        sending={sending}
      />
    </div>
  );
}
