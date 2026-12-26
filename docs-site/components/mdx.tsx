import type { MDXComponents } from 'mdx/types';
import { Tab, Tabs, type TabProps } from 'fumadocs-ui/components/tabs';
import defaultMdxComponents from 'fumadocs-ui/mdx';
import { Mermaid } from './mermaid';

// Hidden tabs stay in the page, so search engines can read them.
const MountedTab = (props: TabProps) => <Tab keepMounted {...props} />;

export const mdxComponents: MDXComponents = { ...defaultMdxComponents, Tab: MountedTab, Tabs, Mermaid };
