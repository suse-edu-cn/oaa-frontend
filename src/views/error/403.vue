<script setup lang="ts">
import ErrorPage from '@/components/ErrorPage.vue'
</script>

<template>
    <ErrorPage code="403" title="无访问权限" description="你当前的权限等级不足以访问此页面" guard-forbidden-back />
</template>
