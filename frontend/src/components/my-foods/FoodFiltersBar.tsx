import type { ReactNode } from 'react';
import { ArrowDownUp, LayoutGrid, List, Search, X } from 'lucide-react';
import { Select } from '@/components/ui/select';

interface FoodFiltersBarProps {
  /** Nothing saved yet: there is nothing to filter. */
  blank?: boolean;
  searchQuery: string;
  setSearchQuery: (val: string) => void;
  searchFilter: string;
  setSearchFilter: (val: string) => void;
  viewMode: string;
  setViewMode: (val: string) => void;
  totalResults: number;
  filteredRecentCount: number;
  filteredFoodsCount: number;
  filteredRecipesCount: number;
  macroFilter?: string;
  setMacroFilter?: (val: string) => void;
  sortBy?: string;
  setSortBy?: (val: string) => void;
  /** Beside the search: creating what is not in the list. */
  action?: ReactNode;
}

const MACROS = [
  { id: 'protein', label: 'Altos en proteína' },
  { id: 'carbs', label: 'Altos en hidratos' },
  { id: 'fat', label: 'Altos en grasas' },
];

export function FoodFiltersBar({
  blank = false,
  searchQuery,
  setSearchQuery,
  searchFilter,
  setSearchFilter,
  viewMode,
  setViewMode,
  totalResults,
  filteredRecentCount,
  filteredFoodsCount,
  filteredRecipesCount,
  macroFilter,
  setMacroFilter,
  sortBy,
  setSortBy,
  action,
}: FoodFiltersBarProps) {
  const kinds = [
    { id: 'all', label: 'Todo', count: totalResults },
    { id: 'foods', label: 'Alimentos', count: filteredFoodsCount },
    { id: 'recipes', label: 'Recetas', count: filteredRecipesCount },
    { id: 'recent', label: 'Recientes', count: filteredRecentCount },
  ];
  const showsFoods = searchFilter === 'all' || searchFilter === 'foods';

  return (
    <div className="mf-filters">
      <div className="mf-search-row">
        <div className="mf-search">
          <Search size={16} aria-hidden="true" className="mf-search-icon" />
          <input
            type="search"
            className="form-input"
            aria-label="Buscar en mis alimentos"
            placeholder="Buscar alimento o receta"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="icon-btn mf-search-clear"
              aria-label="Borrar la búsqueda"
              onClick={() => setSearchQuery('')}
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
        {action}
      </div>

      {!blank && (
        <div className="mf-kinds-row">
          <div className="mf-chips mf-kinds" role="group" aria-label="Qué mostrar">
            {kinds.map((kind) => (
              <button
                key={kind.id}
                type="button"
                className="mf-chip"
                aria-pressed={searchFilter === kind.id}
                onClick={() => setSearchFilter(kind.id)}
              >
                {kind.label}
                <span className="mf-chip-count tabular-nums">{kind.count}</span>
              </button>
            ))}
          </div>
          {showsFoods && macroFilter && setMacroFilter && sortBy && setSortBy && (
            <div className="mf-refine-end">
              {/* En el móvil solo se ve el icono: el menú dice por qué se ordena. */}
              <span className="mf-sort-box" data-on={macroFilter !== 'all' || undefined}>
                <ArrowDownUp size={18} aria-hidden="true" />
                <Select
                  value={macroFilter === 'all' ? sortBy : macroFilter}
                  onChange={(e) => {
                    const macro = MACROS.some((m) => m.id === e.target.value);
                    setMacroFilter(macro ? e.target.value : 'all');
                    if (!macro) setSortBy(e.target.value);
                  }}
                  className="form-input mf-sort"
                  aria-label="Ordenar o filtrar alimentos"
                >
                  <option value="recent">Más recientes</option>
                  <option value="name_asc">Nombre (A-Z)</option>
                  <hr />
                  {MACROS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </Select>
              </span>
              <button
                type="button"
                onClick={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}
                className="icon-btn mf-icon-btn mf-view-toggle"
                aria-label={viewMode === 'grid' ? 'Ver como lista' : 'Ver como cuadrícula'}
              >
                {viewMode === 'grid' ? (
                  <List size={16} aria-hidden="true" />
                ) : (
                  <LayoutGrid size={16} aria-hidden="true" />
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {searchQuery && (
        <p className="mf-results" role="status">
          <span>
            {totalResults} {totalResults === 1 ? 'resultado' : 'resultados'} para «{searchQuery}»
          </span>
          <button
            type="button"
            className="wk-link"
            onClick={() => {
              setSearchQuery('');
              setSearchFilter('all');
            }}
          >
            Quitar filtros
          </button>
        </p>
      )}
    </div>
  );
}
