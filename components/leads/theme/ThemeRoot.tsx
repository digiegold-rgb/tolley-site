import {cookies} from 'next/headers';
import ThemeProvider from './ThemeProvider';
import './theme.css';
import './utilities.css';
export default async function ThemeRoot({children}:{children:React.ReactNode}){
 const selected=(await cookies()).get('tagent-theme')?.value;
 return <ThemeProvider initialTheme={selected==='light'?'light':'dark'}>{children}</ThemeProvider>;
}
