package com.smartpc.common.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

import java.util.concurrent.Executor;
import java.util.concurrent.ThreadPoolExecutor;

@Configuration
@EnableAsync
public class AsyncConfig {

    /**
     * Thread Pool dedicated to Vector Embedding synchronization (ProductVectorSyncService).
     * Requirements:
     * - corePoolSize = 2
     * - maxPoolSize = 4
     * - queueCapacity = 500
     * - RejectedExecutionHandler = DiscardPolicy (CallerRunsPolicy is strictly prohibited to protect HTTP threads)
     * Lost/rejected tasks will remain in PENDING state and be recovered by ProductSyncRecoveryJob.
     */
    @Bean(name = "vectorSyncExecutor")
    public Executor vectorSyncExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(2);
        executor.setMaxPoolSize(4);
        executor.setQueueCapacity(500);
        executor.setThreadNamePrefix("vector-sync-");
        executor.setRejectedExecutionHandler(new ThreadPoolExecutor.DiscardPolicy());
        executor.initialize();
        return executor;
    }

    /**
     * Thread Pool dedicated to async post-commit Order Confirmation Emails (WBS 7.7.5).
     */
    @Bean(name = "orderMailExecutor")
    public Executor orderMailExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(2);
        executor.setMaxPoolSize(4);
        executor.setQueueCapacity(200);
        executor.setThreadNamePrefix("order-mail-");
        executor.setRejectedExecutionHandler(new ThreadPoolExecutor.DiscardPolicy());
        executor.initialize();
        return executor;
    }

    /**
     * Thread Pool gọi API hoàn tiền VNPAY (WBS 7.8.6). Việc bị bỏ khi hàng đợi đầy vẫn PENDING và được RefundRecoveryJob gửi sau.
     */
    @Bean(name = "refundExecutor")
    public Executor refundExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(1);
        executor.setMaxPoolSize(2);
        executor.setQueueCapacity(100);
        executor.setThreadNamePrefix("vnpay-refund-");
        executor.setRejectedExecutionHandler(new ThreadPoolExecutor.DiscardPolicy());
        executor.initialize();
        return executor;
    }
}
