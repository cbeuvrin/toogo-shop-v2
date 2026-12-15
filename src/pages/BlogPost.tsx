import { useEffect, useMemo } from 'react';
import { Helmet } from 'react-helmet-async';
import { useParams, Link } from 'react-router-dom';
import { useBlogPost } from '@/hooks/useBlogPosts';
import { ArrowLeft, Twitter, Facebook, Linkedin } from 'lucide-react';
import { usePlatformFacebookPixel } from '@/hooks/usePlatformFacebookPixel';
import { TableOfContents } from '@/components/blog/TableOfContents';
import { RelatedArticles } from '@/components/blog/RelatedArticles';
import { processHeadingsWithIds, extractHeadings } from '@/lib/blogUtils';
import { BlogFooter, BlogHeader, CreateStoreButton } from '@/components/BlogHeader';
import { formatBlogDate } from '@/components/blog/BlogCard';
import { ToogoFont } from '@/components/ToogoFont';

const shareBtn =
  'inline-flex h-10 items-center gap-2 rounded-full bg-white px-4 text-sm font-medium shadow-[0_1px_2px_rgba(17,17,17,0.05)] ring-1 ring-black/5 transition hover:ring-black/15';

export default function BlogPost() {
  const { slug } = useParams<{ slug: string }>();
  const { data: post, isLoading } = useBlogPost(slug!);
  const { trackPageView, trackViewContent } = usePlatformFacebookPixel();

  useEffect(() => {
    if (post) {
      trackPageView(`/blog/${slug}`, post.title);
      trackViewContent(post.title, 'article', {
        content_category: post.seo_keywords?.[0] || 'blog'
      });
    }
  }, [post, slug]);

  // Process content and extract headings in a single pass
  const { processedContent, headings } = useMemo(() => {
    if (!post?.content) {
      return { processedContent: '', headings: [] };
    }
    
    const processed = processHeadingsWithIds(post.content);
    const extractedHeadings = extractHeadings(processed);
    
    return { 
      processedContent: processed, 
      headings: extractedHeadings 
    };
  }, [post?.content]);

  if (isLoading) {
    return (
      <div className="tg-app flex min-h-screen items-center justify-center bg-background">
        <ToogoFont />
        <p className="text-muted-foreground">Cargando artículo…</p>
      </div>
    );
  }

  if (!post) {
    return (
      <div className="tg-app flex min-h-screen flex-col items-center justify-center gap-5 bg-background px-6 text-center">
        <ToogoFont />
        <p className="text-xl text-muted-foreground">Artículo no encontrado</p>
        <Link to="/blog" className={shareBtn}>
          <ArrowLeft className="h-4 w-4" />
          Volver al blog
        </Link>
      </div>
    );
  }

  const shareUrl = window.location.href;
  const shareText = post.seo_description || post.excerpt || post.title;


  const shareOnTwitter = () => {
    window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`, '_blank');
  };

  const shareOnFacebook = () => {
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`, '_blank');
  };

  const shareOnLinkedIn = () => {
    window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`, '_blank');
  };

  // Generate structured data for SEO
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "headline": post.title,
    "description": post.seo_description || post.excerpt,
    "image": post.featured_image_url,
    "datePublished": post.published_at || post.created_at,
    "dateModified": post.updated_at,
    "author": {
      "@type": "Organization",
      "name": "TOOGO"
    }
  };

  return (
    <>
      <Helmet>
        <title>{post.seo_title || post.title}</title>
        <meta name="description" content={post.seo_description || post.excerpt || ''} />
        {post.seo_keywords && post.seo_keywords.length > 0 && (
          <meta name="keywords" content={post.seo_keywords.join(', ')} />
        )}
        
        {/* Open Graph */}
        <meta property="fb:app_id" content="1595938024873627" />
        <meta property="og:title" content={post.seo_title || post.title} />
        <meta property="og:description" content={post.seo_description || post.excerpt || ''} />
        <meta property="og:type" content="article" />
        <meta property="og:url" content={shareUrl} />
        <meta property="og:site_name" content="TOOGO Blog" />
        {post.featured_image_url && (
          <>
            <meta property="og:image" content={post.featured_image_url} />
            <meta property="og:image:secure_url" content={post.featured_image_url} />
            <meta property="og:image:width" content="1200" />
            <meta property="og:image:height" content="630" />
            <meta property="og:image:alt" content={post.title} />
          </>
        )}
        
        {/* Article specific tags */}
        <meta property="article:published_time" content={post.published_at || post.created_at} />
        <meta property="article:modified_time" content={post.updated_at} />
        <meta property="article:author" content="TOOGO" />
        {post.seo_keywords && post.seo_keywords.slice(0, 5).map((keyword) => (
          <meta key={keyword} property="article:tag" content={keyword} />
        ))}
        
        {/* Twitter Card */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={post.seo_title || post.title} />
        <meta name="twitter:description" content={post.seo_description || post.excerpt || ''} />
        {post.featured_image_url && <meta name="twitter:image" content={post.featured_image_url} />}
        
        {/* Structured Data */}
        <script type="application/ld+json">
          {JSON.stringify(structuredData)}
        </script>
      </Helmet>

      <ToogoFont />
      <div className="tg-app min-h-screen bg-background px-3 pb-3 text-foreground antialiased md:px-4 md:pb-4">
        <BlogHeader />

        <main className="mx-auto max-w-[1180px] px-1 pt-28 md:px-6 md:pt-36">
          {/* Título */}
          <header className="mx-auto max-w-[1000px] md:px-2">
            <Link to="/blog" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-foreground">
              <ArrowLeft className="h-4 w-4" />
              Volver al blog
            </Link>
            <h1 className="mt-6 max-w-[24ch] text-balance text-[clamp(2rem,5vw,3.4rem)] font-bold leading-[1.06] tracking-[-0.035em]">{post.title}</h1>
            <p className="mt-5 text-sm text-muted-foreground">
              {formatBlogDate(post)}
            </p>
          </header>

          {/* Imagen principal */}
          {post.featured_image_url && (
            <div className="mx-auto mt-8 max-w-[1000px] overflow-hidden rounded-[28px] bg-secondary">
              <img
                src={post.featured_image_url}
                alt={post.title}
                className="h-[220px] w-full object-cover sm:h-[300px] md:h-[420px]"
              />
            </div>
          )}

          {/* Contenido + índice */}
          <div className="mx-auto mt-8 max-w-[1000px] rounded-[28px] bg-white px-5 py-8 md:mt-10 md:px-12 md:py-12">
            <div className="lg:grid lg:grid-cols-[1fr_250px] lg:gap-12">
              <article className="min-w-0">
                {post.excerpt && (
                  <p className="mb-8 text-xl leading-relaxed text-muted-foreground">
                    {post.excerpt}
                  </p>
                )}

                {/* Índice: celular y tablet, arriba del contenido */}
                <div className="lg:hidden">
                  {headings.length > 0 && <TableOfContents headings={headings} />}
                </div>

                {processedContent ? (
                  <div
                    className="prose prose-lg max-w-none prose-headings:font-semibold prose-headings:tracking-[-0.02em] prose-headings:scroll-mt-28 prose-a:text-primary prose-img:rounded-2xl"
                    dangerouslySetInnerHTML={{ __html: processedContent }}
                  />
                ) : (
                  <p className="py-12 text-center text-lg text-muted-foreground">
                    Este artículo está siendo procesado…
                  </p>
                )}
              </article>

              {/* Índice: escritorio, a un lado */}
              <aside className="hidden lg:block">
                {headings.length > 0 && <TableOfContents headings={headings} />}
              </aside>
            </div>

            {/* Compartir y temas */}
            <div className="mt-12 border-t border-border pt-8">
              <h3 className="mb-4 text-[15px] font-semibold">Compartir este artículo</h3>
              <div className="flex flex-wrap gap-2.5">
                <button type="button" className={shareBtn} onClick={shareOnTwitter}>
                  <Twitter className="h-4 w-4" />
                  Twitter
                </button>
                <button type="button" className={shareBtn} onClick={shareOnFacebook}>
                  <Facebook className="h-4 w-4" />
                  Facebook
                </button>
                <button type="button" className={shareBtn} onClick={shareOnLinkedIn}>
                  <Linkedin className="h-4 w-4" />
                  LinkedIn
                </button>
              </div>

              {post.seo_keywords && post.seo_keywords.length > 0 && (
                <div className="mt-8">
                  <h3 className="mb-3 text-[15px] font-semibold">Temas relacionados</h3>
                  <div className="flex flex-wrap gap-2">
                    {post.seo_keywords.map((keyword) => (
                      <span key={keyword} className="rounded-full bg-secondary px-3.5 py-1.5 text-sm text-foreground/80">
                        {keyword}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Invitación a crear la tienda */}
          <section className="relative mx-auto mt-10 max-w-[1000px] overflow-hidden rounded-[28px] bg-primary px-6 py-9 text-white md:px-12 md:py-12">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 opacity-60"
              style={{
                backgroundImage:
                  'linear-gradient(rgba(255,255,255,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.12) 1px, transparent 1px)',
                backgroundSize: '48px 48px',
              }}
            />
            <div className="relative flex flex-col items-center gap-6 text-center md:flex-row md:text-left">
              <div className="flex-1">
                <h2 className="text-balance text-[clamp(1.7rem,3.6vw,2.5rem)] font-bold leading-[1.08] tracking-[-0.03em]">
                  ¿Listo para crear tu tienda en línea?
                </h2>
                <p className="mt-3 max-w-[46ch] text-base text-white/85 md:text-lg">
                  Cuéntale a Toogi qué vendes y te arma tu tienda en minutos. Gratis para empezar, sin tarjeta.
                </p>
                <CreateStoreButton
                  label="Crear mi tienda gratis"
                  className="mt-6 !bg-white !text-primary hover:!bg-[#EDF3FD] [&>span]:!bg-primary [&>span]:!text-white"
                />
              </div>
              <img
                src="/assets/blog-cta-mascot.png"
                alt=""
                className="w-32 shrink-0 drop-shadow-2xl md:w-44 lg:w-52"
              />
            </div>
          </section>

          {/* Artículos relacionados */}
          <RelatedArticles currentPostId={post.id} />
        </main>

        <BlogFooter />
      </div>
    </>
  );
}
