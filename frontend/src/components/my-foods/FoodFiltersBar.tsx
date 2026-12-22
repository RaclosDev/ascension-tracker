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
  { id: 'protein', label: 'Proteína' },
  { id: 'carbs', label: 'Hidratos' },
  { id: 'fat', label: 'Grasas' },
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
      )}

      {!blank && showsFoods && macroFilter && setMacroFilter && sortBy && setSortBy && (
        <div className="mf-refine">
          <div className="mf-chips" role="group" aria-label="Macro predominante">
            {MACROS.map((m) => (
              <button
                key={m.id}
                type="button"
                className="mf-chip mf-chip-sm"
                aria-pressed={macroFilter === m.id}
                // Tapping the picked one again shows them all.
                onClick={() => setMacroFilter(macroFilter === m.id ? 'all' : m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
          <div className="mf-refine-end">
            {/* En el móvil solo se ve el icono: el menú dice por qué se ordena. */}
            <span className="mf-sort-box">
              <ArrowDownUp size={18} aria-hidden="true" />
              <Select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="form-input mf-sort"
                aria-label="Ordenar alimentos"
              >
                <option value="recent">Más recientes</option>
                <option value="name_asc">Nombre (A-Z)</option>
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
