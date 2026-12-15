import { Link } from 'react-router-dom';

// Tarjeta de artículo (lista del blog y "Artículos recientes"): blanca,
// redondeada y sin borde, como las de la portada.

interface BlogCardPost {
  id: string;
  slug: string;
  title: string;
  excerpt?: string | null;
  featured_image_url?: string | null;
  published_at?: string | null;
  created_at: string;
}

export const formatBlogDate = (post: { published_at?: string | null; created_at: string }) =>
  new Date(post.published_at || post.created_at).toLocaleDateString('es-MX', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

export const BlogCard = ({ post, headingLevel = 'h2' }: { post: BlogCardPost; headingLevel?: 'h2' | 'h3' }) => {
  const Heading = headingLevel;
  return (
    <Link
      to={`/blog/${post.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded-[24px] bg-white p-2.5 shadow-[0_1px_2px_rgba(17,17,17,0.04)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_18px_40px_rgba(17,17,17,0.09)]"
    >
      {post.featured_image_url && (
        <div className="aspect-[16/9] overflow-hidden rounded-[18px] bg-secondary">
          <img
            src={post.featured_image_url}
            alt={post.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
        </div>
      )}
      <div className="flex flex-1 flex-col px-3.5 pb-3.5 pt-4">
        <Heading className="mb-2 line-clamp-2 text-[1.2rem] font-semibold leading-snug tracking-[-0.02em] transition-colors group-hover:text-primary">
          {post.title}
        </Heading>
        {post.excerpt && <p className="mb-4 line-clamp-3 text-[15px] leading-relaxed text-muted-foreground">{post.excerpt}</p>}
        <span className="mt-auto text-[13px] text-muted-foreground">{formatBlogDate(post)}</span>
      </div>
    </Link>
  );
};
