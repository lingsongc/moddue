// Google's sign-in button, in Google's own colours as its branding requires.
import { Button } from '../../../components/Button/Button';
import styles from './GoogleButton.module.css';

type GoogleButtonProps = {
  onPress(): void;
  isPending?: boolean;
  isDisabled?: boolean;
  height?: number;
  width?: number | string;
};

export function GoogleButton(props: GoogleButtonProps) {
  return <Button {...props} color="#ffffff" onColor="#1f1f1f" className={styles.google} icon={<img src="/google-g.png" alt="" width={20} height={20} />}>Continue with Google</Button>;
}
