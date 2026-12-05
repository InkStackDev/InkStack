import React, { useEffect, useState } from "react";
import { FaCube, FaCode, FaDownload, FaUserFriends, FaWrench, FaPuzzlePiece, FaLayerGroup } from "react-icons/fa";
import PageHeader from "@/components/pageHeader/PageHeader";
import styles from "./ProductList.module.css";
import Loading from "@/components/loading/Loading";
import { ProductService, type ProductPackage } from "@/services/ProductService";

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
    工具: <FaWrench />,
    SDK: <FaCode />,
    插件: <FaPuzzlePiece />,
    平台: <FaLayerGroup />,
};

const TONES = [styles.tone0, styles.tone1, styles.tone2, styles.tone3];

const ProductList: React.FC = () => {
    const [products, setProducts] = useState<ProductPackage[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            try {
                const result = await ProductService.getProducts();
                if (!cancelled) {
                    setProducts(result.list);
                }
            } catch {
                // 错误提示由 Http 拦截器统一处理
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        };
        void load();
        return () => {
            cancelled = true;
        };
    }, []);

    if (loading) {
        return (
            <div className={styles.mainContent}>
                <Loading size="large" />
            </div>
        );
    }

    return (
        <div className={styles.mainContent}>
            <PageHeader
                title={
                    <>
                        <FaCube /> 产品包
                    </>
                }
                description="我们打造的一系列软件产品与工具集"
            />

            <div className={styles.grid}>
                {products.map((product, index) => (
                    <article key={product.id} className={styles.card}>
                        <div className={styles.cardHeader}>
                            <div className={`${styles.cardIcon} ${TONES[index % TONES.length]}`}>
                                {CATEGORY_ICONS[product.category] || <FaCube />}
                            </div>
                            <div className={styles.cardTitleRow}>
                                <h2 className={styles.cardTitle}>{product.name}</h2>
                                <span className={styles.versionBadge}>{product.version}</span>
                            </div>
                        </div>

                        <p className={styles.cardDesc}>{product.description}</p>

                        <div className={styles.cardFooter}>
                            <span className={styles.cardMeta}>
                                <span className={styles.categoryTag}>{product.category}</span>
                                <span className={styles.cardMetric}>
                                    <FaUserFriends /> {product.users} 人使用
                                </span>
                            </span>
                            <a className={styles.actionLink} href={product.link} target="_blank" rel="noreferrer">
                                <FaDownload /> 下载
                            </a>
                        </div>
                    </article>
                ))}
            </div>
            {products.length === 0 && <div className={styles.empty}>暂无产品包</div>}
        </div>
    );
};

export default ProductList;
