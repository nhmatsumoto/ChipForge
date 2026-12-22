import { useRef, useState } from 'react';
import catalog from '../data/catalogo.json';
import { Button } from '../design/ui';
import './catalog.css';

const categoryNames: Record<string, string> = {
  passivos: 'Passivos', semicondutores: 'Semicondutores', circuitos_integrados: 'Circuitos integrados',
  controle: 'Controle', sensoriamento: 'Sensoriamento', protecao: 'Proteção',
  eletromecanicos: 'Eletromecânicos', alimentacao: 'Alimentação', analogicos: 'Analógicos',
  isolamento: 'Isolamento', digital: 'Digital', processamento: 'Processamento',
  sinais_mistos: 'Sinais mistos', atuadores: 'Atuadores', transdutores: 'Transdutores',
  saida: 'Saída', comunicacao: 'Comunicação', interconexao: 'Interconexão', gestao_termica: 'Gestão térmica',
};

function normalize(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase(catalog.idioma).trim();
}

const categories = Object.entries(categoryNames).sort((a, b) => a[1].localeCompare(b[1], catalog.idioma));
const entries = catalog.componentes.map(component => ({
  component,
  searchText: normalize([component.nome, categoryNames[component.categoria], component.descricao,
    ...component.unidades, ...component.tipos_ou_modelos, ...component.exemplos].join(' ')),
}));

type CatalogEntry = (typeof catalog.componentes)[number];

function ComponentDetails({ component: c }: { component: CatalogEntry }) {
  return <>
    <p>{c.descricao}</p>
    <dl>
      <dt>Unidades</dt><dd>{c.unidades.join(', ')}</dd>
      <dt>Tipos ou modelos</dt><dd>{c.tipos_ou_modelos.join(', ')}</dd>
      <dt>Exemplos</dt><dd>{c.exemplos.join(' · ')}</dd>
    </dl>
  </>;
}

export function ToolboxCatalog() {
  return <section className="toolbox-catalog" aria-labelledby="toolbox-catalog-heading">
    <h3 className="group-title" id="toolbox-catalog-heading">Catálogo · {catalog.componentes.length} componentes</h3>
    <div className="parts-scroll">
      {catalog.componentes.map(component => <details key={component.id}>
        <summary>{component.nome}</summary>
        <small>{categoryNames[component.categoria]}</small>
        <ComponentDetails component={component} />
      </details>)}
    </div>
  </section>;
}

export function Catalog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const term = normalize(query);
  const matches = entries.filter(({ component, searchText }) =>
    (!category || component.categoria === category) && searchText.includes(term));

  return <>
    <Button onClick={() => dialog.current?.showModal()}>Catálogo</Button>
    <dialog ref={dialog} className="px-panel catalog" aria-labelledby="catalog-title"
      onKeyDown={e => e.stopPropagation()} onKeyUp={e => e.stopPropagation()}>
      <header>
        <h2 id="catalog-title">Catálogo de componentes</h2>
        <Button size="sm" onClick={() => dialog.current?.close()}>Fechar</Button>
      </header>
      <p>{catalog.escopo}</p>
      <div className="catalog-filters">
        <label>Buscar<input type="search" placeholder="Nome, modelo, unidade ou aplicação"
          value={query} onChange={e => setQuery(e.target.value)} /></label>
        <label>Categoria<select value={category} onChange={e => setCategory(e.target.value)}>
          <option value="">Todas as categorias</option>
          {categories.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
      </div>
      <p role="status">{matches.length} de {catalog.total_componentes} componentes</p>
      <section className="catalog-results" aria-label="Resultados">
        {matches.map(({ component: c }) => <article key={c.id}>
          <small>{categoryNames[c.categoria]}</small>
          <h3>{c.nome}</h3>
          <ComponentDetails component={c} />
        </article>)}
        {matches.length === 0 && <p>Nenhum componente corresponde à busca.</p>}
      </section>
    </dialog>
  </>;
}
