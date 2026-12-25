import Link from 'next/link';
export default function NotFound() { return <div className="glass p-10 text-center"><h1 className="text-[28px]">This page does not exist</h1><p className="mt-3"><Link href="/" className="text-secondary underline underline-offset-4">Go to the start page</Link></p></div>; }
