import { useState, useEffect } from 'react';
import { Helmet } from 'react-helmet-async';
import { useBlogPosts } from '@/hooks/useBlogPosts';
import { Search } from 'lucide-react';
import { usePlatformFacebookPixel } from '@/hooks/usePlatformFacebookPixel';
import { BlogFooter, BlogHeader } from '@/components/BlogHeader';
import { BlogCard } from '@/components/blog/BlogCard';
import { ToogoFont } from '@/components/ToogoFont';

export default function Blog() {
  const [searchTerm, setSearchTerm] = useState('');
  const { data: posts, isLoading } = useBlogPosts('published');
  const { trackPageView } = usePlatformFacebookPixel();

  useEffect(() => {
    trackPageView('/blog', 'TOOGO - Blog');
  }, []);

  const filteredPosts = posts?.filter(post =>
    post.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    post.excerpt?.toLowerCase().includes(searchTerm.toLowerCase())
  ) || [];

  return (
    <>
      <Helmet>
        <title>Blog | TOOGO</title>
        <meta name="description" content="Descubre artículos, guías y consejos sobre e-commerce y ventas online" />
      </Helmet>
      <ToogoFont />

      <div className="tg-app min-h-screen bg-background px-3 pb-3 text-foreground antialiased md:px-4 md:pb-4">
        <BlogHeader />

        <main>
          {/* Encabezado */}
          <section className="mx-auto max-w-[1180px] px-3 pb-10 pt-32 text-center md:px-6 md:pb-14 md:pt-40">
            <p className="text-[13px] font-semibold uppercase tracking-[0.02em]">/ Blog</p>
            <h1 className="mx-auto mt-4 max-w-[16ch] text-balance text-[clamp(2.4rem,6vw,4.2rem)] font-bold leading-[1.04] tracking-[-0.035em]">
              Ideas para vender más en línea
            </h1>
            <p className="mx-auto mt-5 max-w-[44ch] text-lg text-muted-foreground">
              Consejos, guías y tendencias para hacer crecer tu negocio online.
            </p>

            <label className="mx-auto mt-9 flex max-w-[620px] items-center gap-3 rounded-full bg-white py-2 pl-5 pr-2 text-left shadow-[0_10px_30px_rgba(17,17,17,0.07)] ring-1 ring-black/5 focus-within:ring-black/15">
              <Search className="h-5 w-5 shrink-0 text-muted-foreground" />
              <span className="sr-only">Buscar artículos</span>
              <input
                type="search"
                placeholder="Buscar artículos…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground/70"
              />
            </label>
          </section>

          {/* Artículos */}
          <section className="mx-auto max-w-[1180px] px-0 pb-16 md:px-6 md:pb-24">
            {isLoading ? (
              <p className="py-12 text-center text-muted-foreground">Cargando artículos…</p>
            ) : filteredPosts.length === 0 ? (
              <p className="py-12 text-center text-muted-foreground">
                {searchTerm ? 'No se encontraron artículos' : 'Aún no hay artículos publicados'}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:gap-6 lg:grid-cols-3">
                {filteredPosts.map((post) => (
                  <BlogCard key={post.id} post={post} />
                ))}
              </div>
            )}
          </section>
        </main>

        <BlogFooter />
      </div>
    </>
  );
}
