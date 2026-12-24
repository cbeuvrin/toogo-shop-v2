// «General» era la categoría vacía que se creaba con cada tienda nueva: en la tienda
// salía como una categoría más y al darle clic no mostraba nada. Para el comprador
// se quita; cada diseño ya tiene su «Todos» (o «Todo», «Ver catálogo») con todos los
// productos. El vendedor la sigue viendo en su panel, donde puede borrarla.

type CategoryLike = { name?: string | null; slug?: string | null } | null | undefined;

export const isGeneralCategory = (category: CategoryLike): boolean =>
  !!category
  && ((category.slug ?? '').trim().toLowerCase() === 'general'
    || (category.name ?? '').trim().toLowerCase() === 'general');

/** Las categorías que ve el comprador: todas menos «General». */
export function storefrontCategories<T extends CategoryLike>(list: T[] | null | undefined): T[] {
  return (list ?? []).filter((category) => !isGeneralCategory(category));
}

/** Un link viejo a ?category=general muestra todos los productos. */
export const isGeneralCategoryParam = (value: string | null | undefined): boolean =>
  (value ?? '').trim().toLowerCase() === 'general';
