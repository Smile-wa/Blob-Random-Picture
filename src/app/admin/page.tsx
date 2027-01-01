import AdminClient from './AdminClient';

export const metadata = {
  title: '图片管理',
  description: '上传图片到 EdgeOne Blob 存储，管理动态图库',
};

export default function AdminPage() {
  return <AdminClient />;
}
