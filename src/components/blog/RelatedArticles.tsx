import { useBlogPosts } from '@/hooks/useBlogPosts';
import { BlogCard } from './BlogCard';

interface RelatedArticlesProps {
  currentPostId: string;
}

export function RelatedArticles({ currentPostId }: RelatedArticlesProps) {
  const { data: posts, isLoading } = useBlogPosts('published');

  const relatedPosts = posts
    ?.filter(p => p.id !== currentPostId)
    .sort((a, b) => new Date(b.published_at || b.created_at).getTime() -
                     new Date(a.published_at || a.created_at).getTime())
    .slice(0, 3) || [];

  if (isLoading || relatedPosts.length === 0) return null;

  return (
    <section className="mx-auto mt-16 max-w-[1180px] pb-16 md:mt-20 md:pb-24">
      <p className="text-[13px] font-semibold uppercase tracking-[0.02em]">/ Sigue leyendo</p>
      <h2 className="mb-8 mt-3 text-[clamp(1.8rem,3.4vw,2.6rem)] font-bold leading-[1.06] tracking-[-0.035em]">Artículos recientes</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:gap-6 lg:grid-cols-3">
        {relatedPosts.map((post) => (
          <BlogCard key={post.id} post={post} headingLevel="h3" />
        ))}
      </div>
    </section>
  );
}
