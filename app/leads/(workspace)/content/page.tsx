"use client";

import { useState, useCallback, useEffect } from "react";
import { useSession } from "next-auth/react";
import ContentEditor from "@/components/content/ContentEditor";
import PostPreview from "@/components/content/PostPreview";
import { useToast } from "@/components/ui/Toast";

/**
 * /leads/content — Content Hub
 * Quick AI generate + recent posts overview
 */
export default function ContentHubPage() {
  const { data: session } = useSession();
  const { toast } = useToast();
  const subscriberId = session?.user?.id ?? "default";
  const [generating, setGenerating] = useState(false);
  const [generatedBody, setGeneratedBody] = useState("");
  const [generatedHashtags, setGeneratedHashtags] = useState<string[]>([]);
  const [recentPosts, setRecentPosts] = useState<any[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);

  const fetchPosts = useCallback(async () => {
    setLoadingPosts(true);
    try {
      const res = await fetch("/api/content/posts?limit=10");
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast({
          title: "Couldn't load posts",
          description: err?.error ?? `Server returned ${res.status}`,
          variant: "error",
        });
        return;
      }
      const data = await res.json();
      setRecentPosts(data.posts || []);
    } catch (err) {
      toast({
        title: "Network error loading posts",
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    } finally {
      setLoadingPosts(false);
    }
  }, [toast]);

  // Load posts on mount — the previous version used useState() instead of
  // useEffect, which meant posts never actually loaded.
  useEffect(() => {
    fetchPosts();
  }, [fetchPosts]);

  const handleGenerate = async (data: {
    platform: string;
    category: string;
    tone: string;
    customInstructions: string;
  }) => {
    setGenerating(true);
    try {
      const res = await fetch("/api/content/posts/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...data,
          subscriberId: subscriberId || "default",
          saveDraft: false,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast({
          title: "Generation failed",
          description: err?.error ?? `Server returned ${res.status}`,
          variant: "error",
        });
        return;
      }
      const result = await res.json();
      setGeneratedBody(result.generated.body);
      setGeneratedHashtags(result.generated.hashtags);
      toast({ title: "Content generated", variant: "success" });
    } catch (err) {
      toast({
        title: "Network error",
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveDraft = async (data: {
    platform: string;
    body: string;
    hashtags: string[];
    scheduledAt?: string;
  }) => {
    try {
      const res = await fetch("/api/content/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subscriberId,
          platform: data.platform,
          postBody: data.body,
          hashtags: data.hashtags,
          scheduledAt: data.scheduledAt,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast({
          title: "Couldn't save draft",
          description: err?.error ?? `Server returned ${res.status}`,
          variant: "error",
        });
        return;
      }
      setGeneratedBody("");
      setGeneratedHashtags([]);
      toast({ title: "Draft saved", variant: "success" });
      fetchPosts();
    } catch (err) {
      toast({
        title: "Network error",
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    }
  };

  const handlePublish = async (id: string) => {
    try {
      const res = await fetch(`/api/content/posts/${id}/publish`, {
        method: "POST",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast({
          title: "Publish failed",
          description: err?.error ?? `Server returned ${res.status}`,
          variant: "error",
        });
        return;
      }
      toast({ title: "Post published", variant: "success" });
      fetchPosts();
    } catch (err) {
      toast({
        title: "Network error",
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/content/posts/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast({
          title: "Delete failed",
          description: err?.error ?? `Server returned ${res.status}`,
          variant: "error",
        });
        return;
      }
      toast({ title: "Post deleted", variant: "success" });
      fetchPosts();
    } catch (err) {
      toast({
        title: "Network error",
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    }
  };

  return (
    <>
      {/* Sub-nav for content sections */}
      <div className="flex flex-wrap items-center gap-2 mb-6">
          <span className="rounded-lg bg-purple-500/20 text-purple-300 border border-purple-500/30 px-3 py-1 text-xs font-medium">Hub</span>
          <a href="/leads/content/posts" className="rounded-lg bg-white/5 text-white/40 px-3 py-1 text-xs hover:text-white/60 transition-colors">Posts</a>
          <a href="/leads/content/templates" className="rounded-lg bg-white/5 text-white/40 px-3 py-1 text-xs hover:text-white/60 transition-colors">Templates</a>
          <a href="/leads/content/campaigns" className="rounded-lg bg-white/5 text-white/40 px-3 py-1 text-xs hover:text-white/60 transition-colors">Campaigns</a>
          <a href="/leads/content/settings" className="rounded-lg bg-white/5 text-white/40 px-3 py-1 text-xs hover:text-white/60 transition-colors">Settings</a>
        </div>

        <h1 className="text-2xl font-bold text-white mb-1">Content Engine</h1>
        <p className="text-white/40 text-sm mb-6">AI-powered social media content for every platform</p>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left: Editor */}
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-5">
            <h2 className="text-sm font-medium text-white/60 mb-4">Generate Content</h2>
            <ContentEditor
              onGenerate={handleGenerate}
              onSaveDraft={handleSaveDraft}
              generating={generating}
              generatedBody={generatedBody}
              generatedHashtags={generatedHashtags}
            />
          </div>

          {/* Right: Recent Posts */}
          <div>
            <h2 className="text-sm font-medium text-white/60 mb-3">Recent Posts</h2>
            {loadingPosts ? (
              <div className="flex justify-center py-8">
                <div className="w-6 h-6 border-2 border-purple-400/30 border-t-purple-400 rounded-full animate-spin" />
              </div>
            ) : recentPosts.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-8 text-center">
                <p className="text-white/30 text-sm">No posts yet. Generate your first one!</p>
              </div>
            ) : (
              <div className="space-y-3">
                {recentPosts.map((post: any) => (
                  <PostPreview
                    key={post.id}
                    post={post}
                    compact
                    onPublish={handlePublish}
                    onDelete={handleDelete}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
    </>
  );
}
